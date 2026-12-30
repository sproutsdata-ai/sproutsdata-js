/** Live public data: `marketplace` on a search, an agent run and a quote, and what they answer. */

import { describe, expect, it } from 'vitest';

import { ClientValidationError, FeatureNotAvailableError, InternalServerError, PermissionDeniedError, UpstreamTimeoutError } from '../../src/core/errors.js';
import { Balance } from '../../src/resources/credits.js';
import { lookupRef } from '../../src/resources/helpers.js';
import { Runs } from '../../src/resources/runs.js';
import { Search } from '../../src/resources/search.js';
import type { QuoteIn, SearchParams } from '../../src/types/index.js';
import { assertValidRequest, recordedBody, respond } from '../support/answers.js';
import type { Scripted } from '../support/fakes.js';
import { collect, rig } from '../support/rig.js';

const QUESTION = "Notion's rating in the App Store";
const RUN = 'run_0f3a';
const LIVE = { category: 'auto', query: QUESTION, marketplace: true } as const;
const FOUND = {
  status: 'answered',
  source: 'App Store',
  tool_id: 'app-store/app',
  run_id: RUN,
  url: 'https://apps.apple.com/app/id1',
  charged_usd: '0.03',
  tried: [
    { source: 'Google Play', tool_id: 'google-play/app', outcome: 'nothing_found' },
    { source: 'App Store', tool_id: 'app-store/app', outcome: 'answered' },
  ],
};

function answer(marketplace: Record<string, unknown>, rows = 0, reason?: string): Scripted {
  const body = recordedBody<{ meta: Record<string, unknown> }>('search', 'auto');
  return respond('search', 200, {
    ...body,
    results: Array.from({ length: rows }, (_, n) => ({ id: `${RUN}_${String(n)}`, category: 'marketplace', record: { rating: 4.7 } })),
    total: rows,
    has_more: false,
    next_cursor: null,
    resolved_search: null,
    degradation: reason === undefined ? [] : [{ reason, impact: 'recall', detail: '…' }],
    marketplace,
    meta: { ...body.meta, charged_usd: '0.001' },
  });
}

const problem = (status: number, code: string): Scripted =>
  respond('search', status, { type: 'about:blank', title: 'x', status, code, detail: 'x', request_id: 'r' });

describe('marketplace on a search', () => {
  it('is sent only when asked', async () => {
    const r = rig([answer(FOUND, 1), answer(FOUND, 1)]);
    const search = new Search(r.transport);
    await search.search(LIVE);
    await search.search({ category: 'auto', query: QUESTION });
    expect(r.body(0)).toEqual(LIVE);
    expect(r.body(1)).toEqual({ category: 'auto', query: QUESTION });
    assertValidRequest('search', r.body(0));
  });

  it('names its source and both charges', async () => {
    const r = rig([answer(FOUND, 2)]);
    const page = await new Search(r.transport).search(LIVE);
    expect(page.results.map((hit) => hit.category)).toEqual(['marketplace', 'marketplace']);
    expect(page.results[0]?.['record']).toEqual({ rating: 4.7 });
    expect(page.results.map((hit) => lookupRef(hit))).toEqual([undefined, undefined]); // no lookup takes a source's record
    expect(page.marketplace).toMatchObject({ status: 'answered', source: 'App Store', run_id: RUN, charged_usd: '0.03' });
    expect(page.marketplace?.tried.map((t) => t.outcome)).toEqual(['nothing_found', 'answered']);
    expect(page.meta.charged_usd).toBe('0.001');
  });

  it.each([
    ['nothing_found', 'no_match'],
    ['no_source', 'no_match'],
    ['running', 'still_running'],
  ])('says why there are no rows: %s', async (status, reason) => {
    const r = rig([answer({ status, run_id: RUN }, 0, reason)]);
    const page = await new Search(r.transport).search(LIVE);
    expect(page.results).toEqual([]);
    expect(page.marketplace?.status).toBe(status);
    expect(page.degradation[0]?.reason).toBe(reason);
  });

  it.each(['company', 'person', 'patent'])('is refused with a category, before anything is sent: %s', async (category) => {
    const r = rig([]);
    const sent = new Search(r.transport).search({ ...LIVE, category } as unknown as SearchParams);
    await expect(sent).rejects.toThrow("send it with category 'auto'");
    await expect(sent).rejects.toBeInstanceOf(ClientValidationError);
    expect(r.sent).toHaveLength(0);
  });

  it.each([
    [504, 'upstream.timeout', UpstreamTimeoutError],
    [500, 'internal', InternalServerError],
  ])('that may have run is never repeated, though an ordinary search is: %s', async (status, code, error) => {
    // The key makes a repeated search one charge, but the source it ran is charged by its run.
    const live = rig([problem(status, code)]);
    const thrown = new Search(live.transport).search(LIVE);
    await expect(thrown).rejects.toBeInstanceOf(error);
    await expect(thrown).rejects.toThrow('live source a marketplace search runs may have been charged');
    expect(live.sent).toHaveLength(1);

    const ordinary = rig([problem(status, code), answer(FOUND, 1)]);
    await new Search(ordinary.transport).search({ category: 'auto', query: QUESTION });
    expect(ordinary.sent).toHaveLength(2);
  });

  it('refused before it ran is retried, on a walk too', async () => {
    const r = rig([problem(503, 'upstream.unavailable'), answer(FOUND, 1)]);
    expect(await collect(new Search(r.transport).iterSearch(LIVE))).toHaveLength(1);
    expect(r.sent).toHaveLength(2);
  });

  it.each([
    [403, 'auth.insufficient_scope', PermissionDeniedError],
    [501, 'not_implemented', FeatureNotAvailableError],
  ])('the caller cannot use says so: %s', async (status, code, error) => {
    const r = rig([problem(status, code)]);
    await expect(new Search(r.transport).search(LIVE)).rejects.toBeInstanceOf(error);
    expect(r.sent).toHaveLength(1);
  });
});

describe('marketplace on an agent run', () => {
  it('is sent, and the run lists the sources it used', async () => {
    const used = [{ tool_id: 'app-store/app', source: 'App Store', runs: 2, records: 9, charged_usd: 0.06 }];
    const started = recordedBody('runs_retrieve', 'started');
    const r = rig([
      respond('runs_create', 202, recordedBody('runs_create', 'company')),
      respond('runs_retrieve', 200, { ...started, marketplace: used }),
    ]);
    const runs = new Runs(r.transport);
    const handle = await runs.create({ query: 'Apps rated above 4.5', marketplace: true });
    const run = await runs.retrieve(handle.run_id);
    expect(r.body(0)).toEqual({ query: 'Apps rated above 4.5', marketplace: true });
    assertValidRequest('runs_create', r.body(0));
    expect(run.marketplace).toEqual(used);
  });

  it('is quoted with the budget its sources may spend, and for a run only', async () => {
    const body = { ...recordedBody('credits_quote', 'agent_run'), marketplace_budget: 195, marketplace_budget_usd: '1.95' };
    const r = rig([respond('credits_quote', 200, body)]);
    const balance = new Balance(r.transport);
    const asked: QuoteIn = { operation: 'agent_run', effort: 'detailed', marketplace: true };
    const quote = await balance.quote(asked);
    expect(r.body(0)).toEqual(asked);
    expect([quote.marketplace_budget_usd, quote.covered]).toEqual(['1.95', true]);
    await expect(balance.quote({ operation: 'search_auto', marketplace: true })).rejects.toThrow('`marketplace` applies to agent_run only');
    expect(r.sent).toHaveLength(1);
  });
});
