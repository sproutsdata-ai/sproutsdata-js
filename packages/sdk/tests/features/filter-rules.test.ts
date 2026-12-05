/** New vocabulary (S7), and every filter rule the server applies, applied first. */

import { describe, expect, it } from 'vitest';

import { checkKeywordTree } from '../../src/requests/filters.js';
import { searchBody } from '../../src/requests/search.js';
import { Search } from '../../src/resources/search.js';
import type { SearchParams } from '../../src/types/index.js';
import { assertValidRequest, recorded } from '../support/answers.js';
import { rig } from '../support/rig.js';

const COMPANY = { category: 'company', query: 'x' } as const;
const PATENT = { category: 'patent', query: 'x' } as const;

const TREE_7 = { not: { not: { not: { not: { not: { not: 'deep' } } } } } };

const REFUSED: readonly [string, object, object, string | RegExp][] = [
  ['range', COMPANY, { revenue: {} }, 'filters.revenue: requires at least one of gte or lte'],
  ['order', COMPANY, { revenue: { gte: 9, lte: 1 } }, 'gte (9) must not exceed lte (1)'],
  ['preset', COMPANY, { last_funding_date: { preset: 'last_30_days', gte: '2024-01-01' } }, 'preset cannot be combined'],
  ['bound', COMPANY, { last_job_changed: {} }, 'requires a preset, or at least one of gte/lte'],
  ['terms', COMPANY, { industry: {} }, 'requires at least one value in include or exclude'],
  ['text', COMPANY, { title: {} }, 'filters.title: requires at least one value'],
  ['entity', COMPANY, { company: {} }, 'filters.company: requires at least one entry'],
  ['presence', COMPANY, { global_presence: {} }, 'requires at least one of countries, gte, lte'],
  ['countries', COMPANY, { global_presence: { countries: ['deu'], min_countries: 2 } }, 'min_countries counts countries anywhere'],
  ['headcount', COMPANY, { employee_by_department: { bounds: [{ department: 'e', min: 9, max: 1 }] } }, 'min (9) must not exceed max (1)'],
  ['headcount bound', COMPANY, { employee_by_department: { bounds: [{ department: 'e' }] } }, 'requires at least one of min or max'],
  ['group', COMPANY, { employment_history: { groups: [{}] } }, 'requires at least one attribute'],
  ['keywords', COMPANY, { keywords: { target_fields: ['name'] } }, 'or a keyword_tree'],
  ['tree', COMPANY, { keywords: { target_fields: ['name'], keyword_tree: { and: [] } } }, 'keywords.keyword_tree.and: takes a non-empty list'],
  ['keyword set', PATENT, { keywords: { positive: { sets: [{ keywords: [' '] }] } } }, 'keyword set requires at least one entry'],
  ['one set', { category: 'market_report' }, { keywords: { positive: { sets: [{ keywords: ['a'] }, { keywords: ['b'] }] } } }, 'exactly one positive keyword set'],
  ['period', PATENT, { publication_date: {} }, 'at least one of period or last_updated'],
  ['groups', PATENT, { keywords: {} }, 'at least one of positive or negative'],
  ['applicants', PATENT, { applicants: {} }, 'requires at least one entry in include or exclude'],
  ['topic depth', PATENT, { topic: TREE_7 }, /filters\.topic\.not.*: the tree is nested deeper than 6/],
  ['topic size', { category: 'news_article', query: 'x' }, { topic: { or: Array.from({ length: 101 }, (_, i) => `k${String(i)}`) } }, 'filters.topic: at most 100 keywords'],
  ['topic blank', { category: 'trend', query: 'x' }, { topic: '  ' }, 'filters.topic: a keyword cannot be blank'],
  ['match_all', { category: 'funding_round', query: 'x' }, { investors: {} }, 'filters.investors: requires at least one entry in include or exclude'],
  ['funding round', COMPANY, { funding_rounds: { rounds: [{}] } }, 'filters.funding_rounds.rounds[0]: each round needs a stage, a date, down_round or investors'],
  ['funding round, down_round false', COMPANY, { funding_rounds: { rounds: [{ stages: ['series_a'] }, { down_round: false }] } }, 'rounds[1]: each round needs a stage'],
];

describe('filter rules', () => {
  it('a round that names something passes', () => {
    expect(() => searchBody({ ...COMPANY, filters: { funding_rounds: { rounds: [{ down_round: true }, { gte: '2025-01-01' }] } } })).not.toThrow();
  });

  it('a keyword is counted in characters, as the API counts it: an emoji is one', () => {
    expect(() => {
      checkKeywordTree('search', '\u{1F680}'.repeat(60));
    }).not.toThrow();
    expect(() => {
      checkKeywordTree('search', '\u{1F680}'.repeat(101));
    }).toThrow('at most 100 characters');
    expect(() => searchBody({ category: 'company', query: '\u{1F680}'.repeat(1500) })).not.toThrow();
    expect(() => searchBody({ category: 'company', query: '\u{1F680}'.repeat(2001) })).toThrow('query: must be at most 2000 characters');
  });

  it('a domain is blank only as Python reads it (U+FEFF is not whitespace there)', () => {
    expect(() => searchBody({ ...COMPANY, include_domains: ['\u001c'] })).toThrow('a domain cannot be blank');
    expect(() => searchBody({ ...COMPANY, include_domains: ['\ufeff'] })).not.toThrow();
  });

  it.each(REFUSED)('S7: %s is refused as the server refuses it', (_, base, filters, reason) => {
    expect(() => searchBody({ ...base, filters })).toThrow(reason);
  });

  it.each([
    [TREE_7, 'nested deeper than 6'],
    ['x'.repeat(101), 'at most 100 characters'],
    [{ and: ['a'], or: ['b'] }, 'a node is a keyword or one of'],
    [{ xor: ['a'] }, 'a node is a keyword or one of'],
    [{ or: 'a' }, 'keyword_query.or: takes a non-empty list'],
    [{ or: Array.from({ length: 101 }, (_, i) => `k${String(i)}`) }, 'at most 100 keywords'],
  ])('S3: the keyword tree has the server shape and limits (%#)', (tree, reason) => {
    expect(() => {
      checkKeywordTree('search', tree);
    }).toThrow(reason);
  });

  it('S7: a company or person filter set to null is no filter; a document filter set to null is sent', () => {
    expect(() => searchBody({ ...COMPANY, filters: { industry: null } })).toThrow('filters, when provided, must contain at least one filter');
    expect((searchBody({ ...PATENT, filters: { topic: null } }) as { filters?: unknown }).filters).toEqual({ topic: null });
    expect(() => searchBody({ ...PATENT, filters: { topic: undefined } as never })).toThrow('filters, when provided, must contain at least one filter');
  });

  it('S7: bounds that hold pass', () => {
    const filters = {
      revenue: { lte: 5 },
      last_funding_date: { preset: 'last_30_days' },
      global_presence: { min_countries: 3 },
      employee_by_department: { bounds: [{ department: 'e', min: 1, max: 9 }] },
      employment_history: { groups: [{ tenure_gte: 2 }] },
      keywords: { target_fields: ['name'], keyword_tree: { or: ['a', { not: 'b' }] } },
    };
    expect(searchBody({ ...COMPANY, filters } as SearchParams)).toMatchObject({ filters });
    checkKeywordTree('search', '  a  keyword ');
  });

  it('S7: document topics and match_all that hold are sent', () => {
    const funding = searchBody({
      category: 'funding_round',
      query: 'x',
      filters: { topic: { and: ['payments', { not: 'crypto' }] }, investors: { include: [{ value: 'sequoia.com' }], match_all: true } },
    });
    const trend = searchBody({ category: 'trend', filters: { topic: 'ai agents', badges: { include: ['Annual Growth'] } } });
    assertValidRequest('search', funding);
    assertValidRequest('search', trend);
  });

  it('S7: new filters, keyword fields and sort fields are sent as the server reads them', async () => {
    const r = rig([recorded('search', 'company'), recorded('search', 'patent'), recorded('search', 'company'), recorded('search', 'company')]);
    const search = new Search(r.transport);
    await search.search({
      query: 'x',
      filters: {
        hiring_salary: { gte: 50_000 },
        hiring_employment_type: { include: ['full_time'] },
        keywords: { include: ['robots'], target_fields: ['name', 'description'], mode: 'rank_first', keyword_tree: { and: ['robots', { not: 'toys' }] } },
      },
      sort: [{ field: 'employee_range' }, { field: 'location', direction: 'asc' }],
    });
    await search.search({
      category: 'patent',
      filters: { keywords: { positive: { sets: [{ keywords: ['battery'], qualifiers: ['solid'] }] }, negative: { sets: [{ keywords: ['toy'], boost: 0.5 }] } } },
      sort: [{ field: 'publication_date' }],
    });
    await search.search({ query: 'x', sort: [{ field: 'other_industries' }] });
    await search.search({ category: 'person', query: 'x', sort: [{ field: 'title' }, { field: 'sub_department' }] });
    for (const index of [0, 1, 2, 3]) assertValidRequest('search', r.body(index));
    expect((r.body(1) as { filters: { keywords: { negative: { sets: { boost: number }[] } } } }).filters.keywords.negative.sets[0]?.boost).toBe(0.5);
  });

  it('S7: places stated together share a group, sent as given', async () => {
    const r = rig([recorded('search', 'company')]);
    const places = [
      { value: 'Chicago', level: 'city', group: 1 },
      { value: 'Illinois', level: 'state', group: 1 },
      { value: 'Portland', level: 'city', group: 'or' },
    ] as const;
    await new Search(r.transport).search({ ...COMPANY, filters: { geo: { places } } });
    assertValidRequest('search', r.body());
    expect((r.body() as { filters: { geo: unknown } }).filters.geo).toEqual({ places });
  });
});
