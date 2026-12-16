/** `search` and `similar` (S1-S11, M1-M2): bodies, local refusals and pages. */

import { describe, expect, it } from 'vitest';

import { ClientValidationError, CursorExpiredError, PaginationDepthExceededError } from '../../src/core/errors.js';
import { searchBody } from '../../src/requests/search.js';
import { lookupRef } from '../../src/resources/helpers.js';
import { Search } from '../../src/resources/search.js';
import type { SearchEnvelope, SearchHit, SearchParams } from '../../src/types/index.js';
import { assertValidRequest, recorded, recordedBody, respond } from '../support/answers.js';
import { collect, rig } from '../support/rig.js';

const COMPANY = recordedBody<Record<string, unknown> & { results: Record<string, unknown>[] }>('search', 'company');

function page(rows: number, cursor: string | null): Record<string, unknown> {
  const first = COMPANY.results[0];
  return { ...COMPANY, results: Array.from({ length: rows }, (_, i) => ({ ...first, id: `d-${String(i)}.de` })), next_cursor: cursor, has_more: cursor !== null };
}

/** A search row with only what a test names: no score, and none of the partial-match fields. */
const row = (fields: Pick<SearchHit, 'id' | 'category'> & Record<string, unknown>): SearchHit => ({ score: null, matched_filters: null, match_score: null, unmet: null, lookup_ref: null, ...fields });

async function refused(params: unknown, match: RegExp | string): Promise<void> {
  const r = rig([]);
  await expect(new Search(r.transport).search(params as SearchParams)).rejects.toThrow(match);
  await expect(new Search(r.transport).search(params as SearchParams)).rejects.toBeInstanceOf(ClientValidationError);
  expect(r.sent).toHaveLength(0);
}

describe('search', () => {
  it('S1: the category is always sent, company by default', async () => {
    const r = rig([recorded('search', 'company')]);
    await new Search(r.transport).search({ query: 'robotics' });
    expect(r.body()).toEqual({ category: 'company', query: 'robotics' });
    assertValidRequest('search', r.body());
  });

  it('S1: auto takes only query, mode, fields, limit and cursor', async () => {
    const r = rig([recorded('search', 'auto')]);
    const answer = await new Search(r.transport).search({ category: 'auto', query: 'robotics in Germany', limit: 2 });
    expect(r.body()).toEqual({ category: 'auto', query: 'robotics in Germany', limit: 2 });
    expect(answer.resolved_search?.category).toBe('company');
    await refused({ category: 'auto', query: 'x', sort: [] }, "category 'auto' takes only");
    await refused({ category: 'auto', query: 'x', mode: 'fast' }, '`auto` mode only');
  });

  it('S1: a field another category has, or none takes, is refused locally', async () => {
    await refused({ category: 'patent', query: 'x', include_domains: ['a.de'] }, 'include_domains narrow company, person and job_opening');
    await refused({ category: 'company', filters: { nope: {} } }, 'filters.nope: not a field');
    await refused({ category: 'fish', query: 'x' }, 'category must be one of');
    await refused({ category: 'company', query: 'x', limit: 101 }, 'limit: must be at most 100');
    await refused({ category: null, query: 'x' }, 'category must be one of');
  });

  it.each([
    ['company', '   ', '`query` cannot be blank; send words, or leave it out'],
    ['person', '\t\n', '`query` cannot be blank; send words, or leave it out'],
    ['patent', ' ', '`query` cannot be blank; send words, or leave it out'],
    ['company', '\u001c\u3000', '`query` cannot be blank; send words, or leave it out'],
    ['auto', '  ', '`query` cannot be blank; send the question in words'],
  ])('S2: a blank query is refused even beside filters (%s, %j)', async (category, query, message) => {
    // Spaces alone name nothing: the API refuses them, and one that took them would answer (and
    // charge for) the whole index. Blank means Python's whitespace, as the API strips it.
    await refused({ category, query }, message);
    if (category === 'company' || category === 'person') await refused({ category, query, filters: { revenue: { gte: 1 } } }, message);
  });

  it('S2: a zero-width no-break space is a word, as the API reads it', async () => {
    const r = rig([recorded('search', 'company')]);
    await new Search(r.transport).search({ query: '\ufeff' });
    expect(r.body()).toEqual({ category: 'company', query: '\ufeff' });
  });

  it('S12: fields and lock_filters are sent as the server reads them', async () => {
    const r = rig([recorded('search', 'company'), recorded('search', 'auto'), recorded('similar', 'company')]);
    const search = new Search(r.transport);
    await search.search({ query: 'x', lock_filters: true, fields: ['domain', 'account_name'] });
    await search.search({ category: 'auto', query: 'robotics in Germany', fields: ['domain'] });
    await search.similar({ anchors: ['stripe.com'], fields: ['domain'] });
    expect(r.body(0)).toEqual({ category: 'company', query: 'x', lock_filters: true, fields: ['domain', 'account_name'] });
    expect((r.body(1) as { fields: string[] }).fields).toEqual(['domain']);
    expect((r.body(2) as { fields: string[] }).fields).toEqual(['domain']);
    ['search', 'search', 'similar'].forEach((op, i) => {
      assertValidRequest(op, r.body(i));
    });
    await refused({ category: 'auto', query: 'x', lock_filters: true }, "category 'auto' takes only");
  });

  it('S13: partial_matches is sent as given, and read back on each row', async () => {
    const r = rig([recorded('search', 'partial_matches'), recorded('search', 'auto')]);
    const search = new Search(r.transport);
    const page = await search.search({ query: 'payments', partial_matches: true });
    await search.search({ category: 'auto', query: 'payments in Luxembourg', partial_matches: false });
    expect((r.body(0) as { partial_matches: boolean }).partial_matches).toBe(true);
    expect((r.body(1) as { partial_matches: boolean }).partial_matches).toBe(false);
    [0, 1].forEach((i) => {
      assertValidRequest('search', r.body(i));
    });
    const [exact, partial] = [page.results[0], page.results.at(-1)];
    expect([exact?.match_score, exact?.unmet]).toEqual([1, null]);
    expect(partial?.unmet).toEqual([{ filter: 'geo', state: 'near', matched: ['Belgium'] }]);
    expect([page.total, page.total_exact]).toEqual([40, 2]);
  });

  it('S13: a document search cannot ask for partial matches', async () => {
    await refused({ category: 'patent', query: 'solid state battery', partial_matches: false }, 'partial_matches is for company and person searches');
  });

  it('a per-call timeout is a finite, positive number', async () => {
    const r = rig([]);
    for (const timeoutMs of [Number.NaN, Number.POSITIVE_INFINITY, 0]) {
      await expect(new Search(r.transport).search({ query: 'x' }, { timeoutMs })).rejects.toThrow('timeoutMs must be a positive number of milliseconds');
    }
    expect(r.sent).toHaveLength(0);
  });

  it.each(['company', 'person', 'patent', 'auto'])('S2: deep is refused and says where its work went (%s)', async (category) => {
    await refused({ category, query: 'x', mode: 'deep' }, '`deep` search is no longer offered: start an agent run (`runs.create`)');
  });

  it('S3: query and keyword_query are exclusive, and keywords are company-only', async () => {
    await refused({ query: 'x', keyword_query: 'kubernetes' }, 'not both');
    await refused({ category: 'person', keyword_query: 'kubernetes' }, 'searches company text');
    await refused({ category: 'patent', keyword_query: 'kubernetes' }, 'searches company text');
    await refused({ keyword_query: { or: ['a', '  '] } }, 'a keyword cannot be blank');
    await refused({ category: 'company' }, 'provide `query`, `keyword_query` or `filters`');
  });

  it('S4: sort fields fit the category and appear once', async () => {
    await refused({ query: 'x', sort: [{ field: 'tenure' }] }, 'tenure cannot order a company');
    await refused({ category: 'person', query: 'x', sort: [{ field: 'revenue' }] }, 'revenue cannot order a person');
    await refused({ query: 'x', sort: [{ field: 'revenue' }, { field: 'revenue', direction: 'asc' }] }, 'duplicate field');
    await refused({ category: 'patent', query: 'x', sort: [{ field: 'publication_date' }, { field: 'publication_date' }] }, 'duplicate field');
  });

  it('S5: domains never beside a company filter, and never blank', async () => {
    const company = { company: { include: [{ value: 'a.de', by: 'domain' }] } };
    await refused({ query: 'x', include_domains: ['a.de'], filters: company }, 'two ways to say');
    await refused({ category: 'job_opening', query: 'x', exclude_domains: ['a.de'], filters: company }, 'two ways to say');
    await refused({ query: 'x', exclude_domains: [' '] }, 'cannot be blank');
  });

  it('S6: documents refuse company filters and an empty intent', async () => {
    await refused({ category: 'patent', filters: { industry: { include: ['x'] } } }, 'filters.industry: not a field');
    await refused({ category: 'patent', filters: { status: 'granted' } }, 'or `filters` that narrow the search');
    await refused({ category: 'patent', query: 'x', filters: {} }, 'must contain at least one filter');
    await refused({ category: 'trend', filters: { growth: [] } }, 'or `filters` that narrow the search');
  });

  it('S6: an empty filter beside a value or a query is sent', () => {
    const narrowed = { category: 'trend', filters: { growth: [], topic: 'ai' } } as const;
    const worded = { category: 'trend', query: 'x', filters: { growth: [] } } as const;
    expect(searchBody(narrowed)).toEqual(narrowed);
    expect(searchBody(worded)).toEqual(worded);
  });

  it('S6: job openings take domains, which narrow on their own', async () => {
    const r = rig([respond('search', 200, { ...COMPANY, results: [], next_cursor: null, has_more: false })]);
    await new Search(r.transport).search({ category: 'job_opening', include_domains: ['stripe.com'] });
    expect(r.body()).toEqual({ category: 'job_opening', include_domains: ['stripe.com'] });
    assertValidRequest('search', r.body());
  });

  it('S9: resolved search and suggestion are read, and new enum values kept', async () => {
    const body = { ...COMPANY, resolved_search: { ...(COMPANY['resolved_search'] as object), semantic_scope: 'company' }, suggestion: { kind: 'search', category: 'person', message: 'try people' } };
    const r = rig([respond('search', 200, body)]);
    const answer: SearchEnvelope = await new Search(r.transport).search({ query: 'x' });
    expect(answer.resolved_search?.semantic_scope).toBe('company');
    expect(answer.suggestion).toEqual({ kind: 'search', category: 'person', message: 'try people' });
    const galaxy: SearchEnvelope['results'][number]['category'] = 'galaxy';
    expect(galaxy).toBe('galaxy');
  });

  it('an empty answer reads why, what to leave out, and which filters are thin', async () => {
    // An empty answer says why (no_match, relax, sparse filters), the balance comes back, and
    // `environment` is deprecated (and absent from older builds).
    const { environment: _dropped, ...meta } = COMPANY['meta'] as Record<string, unknown>;
    const body = {
      ...COMPANY,
      results: [],
      total: 0,
      has_more: false,
      next_cursor: null,
      suggestion: {
        kind: 'relax',
        category: null,
        message: '0 with every filter; 40 without HQ in Iceland.',
        without: [{ filter: 'hq_country', label: 'HQ in Iceland', total: 40 }],
      },
      degradation: [
        { reason: 'no_match', impact: 'recall', detail: 'No company there has 5,000+ staff.' },
        { reason: 'sparse_filter', impact: 'recall', detail: 'Revenue has low coverage.' },
      ],
      resolved_search: {
        ...(COMPANY['resolved_search'] as object),
        sparse_filters: [{ filter: 'revenue', label: 'Revenue', record_type: 'company', no_data: false }],
      },
      meta: { ...meta, credits_balance: 412.5 },
    };
    const r = rig([respond('search', 200, body)]);
    const answer: SearchEnvelope = await new Search(r.transport).search({ query: 'companies in Iceland with 5,000+ staff' });
    const suggestion = answer.suggestion;
    expect(suggestion?.kind).toBe('relax');
    expect(suggestion?.category).toBeNull();
    expect(suggestion?.without).toEqual([{ filter: 'hq_country', label: 'HQ in Iceland', total: 40 }]);
    expect(answer.degradation.map((d) => d.reason)).toEqual(['no_match', 'sparse_filter']);
    expect(answer.resolved_search?.sparse_filters[0]).toMatchObject({ label: 'Revenue', no_data: false });
    expect(answer.meta.credits_balance).toBe(412.5);
    expect(answer.meta.environment).toBeUndefined();
  });

  it('S10: lookupRef per category', () => {
    const company = recordedBody<SearchEnvelope>('search', 'company').results[0];
    const person = recordedBody<SearchEnvelope>('search', 'person').results[0];
    const patent = recordedBody<SearchEnvelope>('search', 'patent').results[0];
    if (company === undefined || person === undefined || patent === undefined) throw new Error('fixtures have rows');
    // A company row's id is its sealed index id; the lookup uses its domain.
    expect(lookupRef(company)).toEqual({ category: 'company', by: 'domain', value: company['domain'] });
    expect(lookupRef(person)).toEqual({ category: 'person', by: 'li_url', value: 'https://www.linkedin.com/in/alex-example-0' });
    expect(lookupRef(patent)).toEqual({ category: 'patent', by: undefined, value: patent.id });
    expect(lookupRef(row({ id: 'd1_abc', category: 'news_article' }))).toEqual({ category: 'news_article', by: 'id', value: 'd1_abc' });
    expect(lookupRef(row({ id: 'c456', category: 'person' }))).toBeUndefined();
    expect(lookupRef(row({ id: '0f7a39dd2e81c6b4', category: 'company', linkedin_url: 'https://www.linkedin.com/company/x' }))).toEqual({ category: 'company', by: 'li_url', value: 'https://www.linkedin.com/company/x' });
    expect(lookupRef(row({ id: '0f7a39dd2e81c6b4', category: 'company' }))).toBeUndefined();
    expect(lookupRef(row({ id: '0123456789abcdef', category: 'trend' }))).toBeUndefined();
  });

  it("S10: lookupRef prefers the API's own lookup_ref", () => {
    // A row whose `fields` left out its domain is still lookable: the API said how.
    const narrowed = row({ id: '0f7a39dd2e81c6b4', category: 'company', lookup_ref: { route: '/v1/entities/companies', by: 'domain', id: 'acme.com' } });
    const news = row({ id: 'd1_abc', category: 'news_article', lookup_ref: { route: '/v1/entities/news', by: 'id', id: 'd1_abc' } });
    expect(lookupRef(narrowed)).toEqual({ category: 'company', by: 'domain', value: 'acme.com' });
    expect(lookupRef(news)).toEqual({ category: 'news_article', by: 'id', value: 'd1_abc' });
  });
});

describe('search pages', () => {
  it('S11: iterSearch follows next_cursor through short pages and stops on null', async () => {
    const r = rig([respond('search', 200, page(2, 'c1')), respond('search', 200, page(0, 'c2')), respond('search', 200, page(1, null))]);
    const rows = await collect(new Search(r.transport).iterSearch({ query: 'x', limit: 2 }));
    expect(rows.map((row) => row.id)).toEqual(['d-0.de', 'd-1.de', 'd-0.de']);
    expect(r.sent.map((s) => (s.body as { cursor?: string }).cursor)).toEqual([undefined, 'c1', 'c2']);
  });

  it("S11: a caller's key and request id go with the first page only", async () => {
    const r = rig([respond('search', 200, page(2, 'c1')), respond('search', 200, page(1, null))]);
    await collect(new Search(r.transport).iterSearch({ query: 'x', limit: 2 }, { idempotencyKey: 'k-1', requestId: 'req_1' }));
    const [first, later] = r.sent;
    expect([first?.headers.get('idempotency-key'), first?.headers.get('x-request-id')]).toEqual(['k-1', 'req_1']);
    expect(later?.headers.get('idempotency-key')).not.toBe('k-1');
    expect(later?.headers.get('idempotency-key')).toMatch(/^sdk-/);
    expect(later?.headers.has('x-request-id')).toBe(false);
  });

  it('S11: maxResults asks the last page only for the rows still wanted', async () => {
    const r = rig([respond('search', 200, page(4, 'c1')), respond('search', 200, page(1, 'c2'))]);
    const rows = await collect(new Search(r.transport).iterSearch({ query: 'x', limit: 4, maxResults: 5 }));
    expect(rows).toHaveLength(5);
    expect(r.sent.map((s) => (s.body as { limit: number }).limit)).toEqual([4, 1]);
  });

  it('S11: depth past ten thousand is refused locally', async () => {
    const r = rig(Array.from({ length: 100 }, (_, i) => respond('search', 200, page(100, `c${String(i)}`))));
    await expect(collect(new Search(r.transport).iterSearch({ query: 'x', limit: 100 }))).rejects.toBeInstanceOf(PaginationDepthExceededError);
    expect(r.sent).toHaveLength(100);
  });

  it('S11: an expired cursor is its own error, and maxResults is at least one', async () => {
    const problem = { type: 'about:blank', title: 'Cursor expired', status: 422, code: 'pagination.cursor_expired', detail: 'older than 24h', request_id: 'r1' };
    const r = rig([respond('search', 422, problem)]);
    await expect(new Search(r.transport).search({ query: 'x', cursor: 'old' })).rejects.toBeInstanceOf(CursorExpiredError);
    expect(() => new Search(r.transport).iterSearch({ query: 'x', maxResults: 0 })).toThrow('maxResults must be a whole number of at least 1');
  });
});

describe('similar', () => {
  it('M1: similar is companies only and takes bare domains', async () => {
    const r = rig([recorded('similar', 'company')]);
    await new Search(r.transport).similar({ anchors: ['stripe.com', { value: 'Adyen', by: 'name' }] });
    expect(r.body()).toEqual({ anchors: [{ value: 'stripe.com' }, { value: 'Adyen', by: 'name' }] });
    assertValidRequest('similar', r.body());
    await expect(new Search(r.transport).similar({ anchors: ['a.de'], category: 'person' as 'company' })).rejects.toThrow("category must be 'company'");
    await expect(new Search(r.transport).similar({ anchors: 'stripe.com' as unknown as string[] })).rejects.toThrow('anchors must be a list');
  });

  it('M2: resolved filters carry anchors and combine', async () => {
    const r = rig([recorded('similar', 'company'), recorded('similar', 'company')]);
    const answer = await new Search(r.transport).similar({ anchors: ['stripe.com'], combine: 'or', limit: 2 });
    const rows = await collect(new Search(r.transport).iterSimilar({ anchors: ['stripe.com'], maxResults: 1 }));
    expect(answer.resolved_search?.filters['combine']).toBe('and');
    expect(rows).toHaveLength(1);
    expect((r.body(1) as { limit: number }).limit).toBe(1);
  });
});
