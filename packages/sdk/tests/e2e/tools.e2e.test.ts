/**
 * Phase 8 live: each tool once through `Toolset`, on the real stack. The tools answer a model
 * in the shape of `spec/tools/`; here that shape meets the real backend, which the parity
 * fixtures only imitate.
 */

import { describe, expect, it } from 'vitest';

import { AuthenticationError } from '../../src/index.js';
import { type LookupToolResult, Toolset, type ToolResult } from '../../src/tools/index.js';
import { arm, client, setting, STACK } from './stack.js';

const rows = (result: ToolResult): readonly Record<string, unknown>[] => {
  if (!('interpreted_as' in result)) throw new Error(`expected a page, got ${JSON.stringify(result)}`);
  return result.results;
};

const lookupOf = (result: ToolResult): LookupToolResult => {
  if ('interpreted_as' in result || !('results' in result)) throw new Error(`expected a lookup, got ${JSON.stringify(result)}`);
  return result;
};

const matchOf = (record: Readonly<Record<string, unknown>> | string): unknown => (typeof record === 'string' ? record : record['match']);

describe.skipIf(STACK === undefined)('tools on the stack', () => {
  it('a search answers with rows a lookup can take, and the lookup finds the record', async () => {
    const tools = new Toolset(client());
    const search = await tools.run('sprouts_search', { query: 'robotics', limit: 3 });
    const found = rows(search).find((row) => (row['lookup'] as { by?: string } | undefined)?.by === 'domain');
    expect('interpreted_as' in search && Object.keys(search.interpreted_as).sort()).toEqual(['conflicts', 'filters', 'source']);
    const value = (found?.['lookup'] as { value: string }).value;
    const lookup = await tools.run('sprouts_entity_lookup', { category: 'company', ids: [value], fields: ['account_name'] });
    const hit = lookupOf(lookup).results[0];
    expect(hit?.found).toBe(true);
    expect(Object.keys(hit?.matches[0] ?? {}).every((key) => ['id', 'account_name', 'match'].includes(key))).toBe(true);
  });

  it('a person by name and employer is one person, and a crowded name says how to narrow it', async () => {
    const result = lookupOf(await new Toolset(client()).run('sprouts_entity_lookup', {
      category: 'person',
      ids: ['Alex Example', 'Alex Sample'],
      by: 'name',
      employers: ['example-1.de', ''],
    }));
    const [one, crowded] = result.results;
    expect([one?.query, one?.total, one?.matches.map(matchOf)]).toEqual(['Alex Example', 1, ['exact']]);
    expect(crowded?.has_more).toBe(true);
    expect(crowded?.matches).toHaveLength(10);
    expect(result.caveats.at(-1)).toMatch(/^more_candidates: Alex Sample /);
  });

  it('a look-alike names its anchor and leaves it out', async () => {
    const result = await new Toolset(client()).run('sprouts_similar', { anchors: [{ value: 'stripe.com' }], limit: 3 });
    expect(rows(result).every((row) => row['domain'] !== 'stripe.com')).toBe(true);
  });

  it('a gateway answer is retried, and one that persists comes back as data', async () => {
    const tools = new Toolset(client({ baseUrl: setting('SPROUTSDATA_E2E_FAULT_URL') }));
    await arm('/v1/search', 502);
    expect('error' in (await tools.run('sprouts_search', { query: 'robotics', limit: 1 }))).toBe(false);
    await arm('/v1/search', 502, 3); // the first attempt and both retries
    const result = await tools.run('sprouts_search', { query: 'robotics', limit: 1 });
    expect('error' in result && [result.error.code, result.error.retryable]).toEqual(['http.502', false]);
  });

  it('a rejected key is thrown', async () => {
    const tools = new Toolset(client({ key: `sk_dsp_live_${'x'.repeat(43)}` }));
    await expect(tools.run('sprouts_search', { query: 'robotics' })).rejects.toBeInstanceOf(AuthenticationError);
  });
});
