/** The Tools API (T1-T9): the catalog, quotes, and runs from start to settled. */

import { describe, expect, it } from 'vitest';

import { DEFAULTS } from '../../src/generated/defaults.js';
import { ClientValidationError, ConcurrencyLimitError, ConflictError, FeatureNotAvailableError, InvalidRequestError, PermissionDeniedError, WaitTimeoutError } from '../../src/core/errors.js';
import { ToolRuns, Tools } from '../../src/resources/tools.js';
import type { ToolRunResult } from '../../src/types/index.js';
import { assertValidRequest, recorded, recordedBody, respond } from '../support/answers.js';
import { collect, type Rig, rig } from '../support/rig.js';

const PRODUCT = 'amazon/product';
const JOBS = 'linkedin/job-find-by-keyword';
const PENDING = recordedBody<ToolRunResult>('tools_start_run', 'pending');

const run = (status: string): Record<string, unknown> => ({ ...PENDING, status });
const paths = (r: Rig): string[] => r.sent.map((s) => s.url.pathname.replace('/backend', ''));
const keys = (r: Rig): (string | null)[] => r.sent.map((s) => s.headers.get('idempotency-key'));

function problem(status: number, code: string): Record<string, unknown> {
  return { type: `https://dashboard.sproutsdata.ai/errors/${code.replaceAll(/[._]/gu, '-')}`, title: 'No', status, code, request_id: 'r' };
}

/** A clock that moves forward by each wait, so a wait's limit is reached. */
function ticking(r: Rig): () => number {
  let now = 0;
  r.clock.now = () => now;
  r.clock.sleep = (ms) => {
    r.clock.sleeps.push(ms);
    now += ms;
    return Promise.resolve();
  };
  return () => now;
}

describe('tools', () => {
  it("T1: the catalog is read at the backend's paths", async () => {
    const r = rig([
      recorded('tools_categories', 'all'),
      recorded('tools_groups', 'by_query'),
      recorded('tools_group', 'one'),
      recorded('tools_list', 'by_query'),
      recorded('tools_detail', 'priced'),
    ]);
    const tools = new Tools(r.transport);
    const categories = await tools.categories();
    const groups = await tools.groups({ category: 'ecommerce', q: 'amazon' });
    const slug = groups.items[0]?.slug ?? '';
    const group = await tools.group(slug);
    const found = await tools.list({ q: 'amazon product', limit: 3 });
    const detail = await tools.retrieve(PRODUCT);
    expect([categories.items.length > 0, group.tools.length > 0, found.items.length > 0]).toEqual([true, true, true]);
    expect([detail.id, detail.available]).toEqual([PRODUCT, true]);
    expect(paths(r)).toEqual(['/tools/v1/categories', '/tools/v1/groups', `/tools/v1/groups/${slug}`, '/tools/v1/tools', `/tools/v1/tools/${PRODUCT}`]);
    expect(r.query(1)).toEqual({ category: 'ecommerce', q: 'amazon' });
    expect(r.query(3)).toEqual({ q: 'amazon product', limit: '3' });
  });

  it("T1: a price is the backend's, per 10 records or per call", async () => {
    const r = rig([recorded('tools_detail', 'priced'), recorded('tools_detail', 'unpriced')]);
    const tools = new Tools(r.transport);
    const priced = await tools.retrieve(PRODUCT);
    const unpriced = await tools.retrieve('linkedin/company');
    expect([priced.price.basis, priced.price.credits, priced.price.record_block]).toEqual(['per_call', 3, 10]);
    expect([unpriced.available, unpriced.price.charged]).toEqual([false, false]);
  });

  it.each(['amazon', 'Amazon/Product', 'amazon/product/x', 'amazon/'])('T2: a tool id is checked before sending (%s)', async (tool) => {
    const r = rig([]);
    const tools = new Tools(r.transport);
    await expect(tools.retrieve(tool)).rejects.toThrow(/^tools\.retrieve: tool: must match/u);
    await expect(tools.quote(tool, {})).rejects.toThrow(/^tools\.quote: tool: must match/u);
    expect(r.sent).toHaveLength(0);
  });

  it('T2: a long name is one id of at most 80 characters', async () => {
    const longName = 'amazon/products-global-find-by-best-sellers-url'; // a 40-character name
    const r = rig([recorded('tools_detail', 'priced')]);
    const tools = new Tools(r.transport);
    await tools.retrieve(longName);
    await expect(tools.retrieve(`a/${'b'.repeat(79)}`)).rejects.toThrow(/^tools\.retrieve: tool: must be at most 80/u);
    expect(paths(r)).toEqual([`/tools/v1/tools/${longName}`]);
  });

  it('T3: a quote sends the input and reads what a run would hold', async () => {
    const r = rig([recorded('tools_quote', 'priced'), recorded('tools_quote', 'input_invalid')]);
    const tools = new Tools(r.transport);
    const input = { keyword: 'product manager', location: 'Paris', limit: 3 };
    const quote = await tools.quote(JOBS, input);
    const refused = await tools.quote(PRODUCT, { title: 'not an argument' }).catch((err: unknown) => err);
    expect([quote.available, quote.max_credits, quote.price.basis]).toEqual([true, 3, 'per_10_records']);
    expect(paths(r)[0]).toBe(`/tools/v1/tools/${JOBS}/quote`);
    expect(r.body()).toEqual({ input });
    assertValidRequest('tools_quote', r.body());
    expect(refused).toBeInstanceOf(InvalidRequestError);
    expect((refused as InvalidRequestError).code).toBe('tools.input_invalid');
    expect((refused as InvalidRequestError).extra).toHaveProperty('errors');
  });

  it('T4: a start sends its key and answers the ended or going run', async () => {
    const r = rig([recorded('tools_start_run', 'answered'), recorded('tools_start_run', 'pending')]);
    const runs = new ToolRuns(r.transport);
    const input = { asin: 'B0CP9YB3Q4' };
    const ended = await runs.start({ tool: PRODUCT, input, wait_seconds: 20 });
    const going = await runs.start({ tool: JOBS, input: { keyword: 'x' } }, { idempotencyKey: 'mine-1' });
    expect([ended.status, ended.cost.credits_charged, ended.cost.price_credits]).toEqual(['succeeded', 3, 3]);
    expect(going.status).toBe('queued');
    expect(r.body()).toEqual({ tool: PRODUCT, input, wait_seconds: 20 });
    assertValidRequest('tools_start_run', r.body());
    expect(keys(r)[0]).toMatch(/^sdk-/u);
    expect(keys(r)[1]).toBe('mine-1');
  });

  it('T4: a start whose answer timed out is repeated with its key', async () => {
    const timeout = { ...problem(504, 'upstream.timeout'), detail: 'Tools did not answer in time.' };
    const r = rig([respond('tools_start_run', 504, timeout), recorded('tools_start_run', 'replayed')]);
    const replayed = await new ToolRuns(r.transport).start({ tool: PRODUCT, input: { asin: 'B0CP9YB3Q4' }, wait_seconds: 20 });
    expect(replayed.replayed).toBe(true);
    expect(keys(r)[0]).toBe(keys(r)[1]);
    expect(r.body(0)).toEqual(r.body(1));
  });

  it('T4: wait_seconds is checked before sending', async () => {
    const r = rig([]);
    await expect(new ToolRuns(r.transport).start({ tool: PRODUCT, wait_seconds: -1 })).rejects.toBeInstanceOf(ClientValidationError);
    expect(r.sent).toHaveLength(0);
  });

  it.each([
    [503, 'tools.not_priced', FeatureNotAvailableError],
    [429, 'tools.too_many_runs', ConcurrencyLimitError],
    [409, 'tools.idempotency_key_reused', ConflictError],
    [403, 'auth.insufficient_scope', PermissionDeniedError],
  ] as const)('T5: a refused start is thrown at once (%s %s)', async (status, code, error) => {
    const r = rig([respond('tools_start_run', status, problem(status, code), { 'retry-after': '1' })]);
    await expect(new ToolRuns(r.transport).start({ tool: PRODUCT, input: { asin: 'B0CP9YB3Q4' } })).rejects.toBeInstanceOf(error);
    expect(r.sent).toHaveLength(1);
  });

  it('T5: a busy Tools service is waited out', async () => {
    const r = rig([respond('tools_start_run', 429, problem(429, 'tools.busy'), { 'retry-after': '5' }), recorded('tools_start_run', 'answered')]);
    const ended = await new ToolRuns(r.transport).start({ tool: PRODUCT, input: { asin: 'B0CP9YB3Q4' } });
    expect(ended.status).toBe('succeeded');
    expect(r.clock.sleeps).toEqual([5000]);
  });

  it('T6: wait polls until the run ends, and returns an unsuccessful one', async () => {
    const r = rig([respond('tools_run', 200, run('queued')), respond('tools_run', 200, run('running')), recorded('tools_run', 'settled')]);
    const ended = await new ToolRuns(r.transport).wait(PENDING.run_id, {}, { requestId: 'poll-1' });
    const noMatch = rig([respond('tools_run', 200, run('no_match'))]);
    expect([ended.status, ended.cost.credits_charged]).toEqual(['succeeded', 3]);
    expect(r.clock.sleeps).toEqual([2000, 3000]);
    expect(r.sent.every((s) => s.headers.get('x-request-id') === 'poll-1')).toBe(true);
    expect((await new ToolRuns(noMatch.transport).wait(PENDING.run_id)).status).toBe('no_match');
  });

  it('T6: wait keeps the spec rhythm (spec/defaults.json toolsRunWait) and times out with the last run', async () => {
    const r = rig([respond('tools_run', 200, run('running'))]);
    const waited = ticking(r);
    const error = await new ToolRuns(r.transport).wait(PENDING.run_id).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(WaitTimeoutError);
    expect((error as WaitTimeoutError).last).toMatchObject({ status: 'running' });
    expect(r.clock.sleeps.slice(0, 5)).toEqual([2000, 3000, 4500, 6750, 10_000]);
    expect(waited()).toBeGreaterThan(DEFAULTS.toolsRunWait.deadlineMs - 10_000);
    expect(waited()).toBeLessThanOrEqual(DEFAULTS.toolsRunWait.deadlineMs);
  });

  it('T7: runs are listed by cursor', async () => {
    const first = recordedBody<{ items: unknown[]; next_cursor: string }>('tools_runs', 'first_page');
    const last = { items: first.items.slice(0, 1), next_cursor: null };
    const r = rig([respond('tools_runs', 200, first), respond('tools_runs', 200, first), respond('tools_runs', 200, last)]);
    const runs = new ToolRuns(r.transport);
    const page = await runs.list({ tool: PRODUCT, status: 'succeeded', limit: 2 });
    const rows = await collect(runs.iterList({ limit: 2 }));
    expect(page.next_cursor).toBe(first.next_cursor);
    expect(rows).toHaveLength(first.items.length + 1);
    expect(r.query(0)).toEqual({ tool: PRODUCT, status: 'succeeded', limit: '2' });
    expect(r.query(2)).toEqual({ limit: '2', cursor: first.next_cursor });
    await expect(runs.list({ limit: 101 })).rejects.toThrow('limit must be an integer between 1 and 100');
  });

  it('T8: a run is read and cancelled by its id', async () => {
    const r = rig([recorded('tools_run', 'settled'), recorded('tools_cancel_run', 'cancelled'), recorded('tools_cancel_run', 'finished')]);
    const runs = new ToolRuns(r.transport);
    const read = await runs.retrieve(PENDING.run_id);
    const cancelled = await runs.cancel(PENDING.run_id);
    const ended = await runs.cancel(PENDING.run_id).catch((err: unknown) => err);
    expect(read.cost.price_credits).toBe(read.cost.credits_charged);
    expect(['queued', 'running', 'cancelled']).toContain(cancelled.status);
    expect((ended as ConflictError).code).toBe('tools.run_finished');
    expect(paths(r)).toEqual([`/tools/v1/runs/${PENDING.run_id}`, ...Array.from({ length: 2 }, () => `/tools/v1/runs/${PENDING.run_id}/cancel`)]);
  });

  it('T9: runs are reached through tools', () => {
    const r = rig([]);
    const tools = new Tools(r.transport);
    expect(tools.runs).toBeInstanceOf(ToolRuns);
    expect(tools.runs).toBe(tools.runs);
  });
});
