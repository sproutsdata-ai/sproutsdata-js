/**
 * The Tools API through the SDK: the backend in front, the Tools service behind it, the ledger.
 * The Tools service replays recorded vendor answers (sproutsdata-py `e2e/config.py`, `TOOL_*`),
 * and the backend prices them from the stack's cards: 3 credits per 10 records.
 */

import { describe, expect, it } from 'vitest';

import { FeatureNotAvailableError, PermissionDeniedError } from '../../src/core/errors.js';
import type { SproutsData } from '../../src/index.js';
import { arm, client, setting, STACK } from './stack.js';

const PRICE = 3;
const PRODUCT = { tool: 'amazon/product', input: { asin: 'B0CP9YB3Q4' } };
const JOBS = { tool: 'linkedin/job-find-by-keyword', input: { keyword: 'product manager', location: 'Paris', country: 'FR', time_range: 'month', limit: 3 } };
const NO_MATCH = { tool: 'amazon/product', input: { asin: 'B000000000' } };
const UNPRICED = { tool: 'linkedin/company', input: { url: 'https://www.linkedin.com/company/sprouts-ai' } };

const available = async (sdk: SproutsData): Promise<number> => (await sdk.credits.retrieve()).available;
const key = (name: string): string => `e2e-js-${name}-${Math.random().toString(16).slice(2, 10)}`;

describe.skipIf(STACK === undefined)('the Tools API on the stack', () => {
  it("the catalog answers with the backend's prices", async () => {
    const sdk = client();
    const categories = await sdk.tools.categories();
    const found = await sdk.tools.list({ q: 'amazon product', limit: 3 });
    const priced = await sdk.tools.retrieve(PRODUCT.tool);
    const unpriced = await sdk.tools.retrieve(UNPRICED.tool);
    const quote = await sdk.tools.quote(JOBS.tool, JOBS.input);
    expect(categories.items.length).toBeGreaterThan(0);
    expect(found.items.length).toBeGreaterThan(0);
    expect([priced.price.basis, priced.price.credits, priced.available]).toEqual(['per_call', 3, true]);
    expect(unpriced.available).toBe(false);
    expect([quote.max_credits, quote.price.basis, quote.available]).toEqual([3, 'per_10_records', true]);
  });

  it('a run answered within its wait is charged once on the ledger', async () => {
    const sdk = client();
    const before = await available(sdk);
    const run = await sdk.tools.runs.start({ ...PRODUCT, wait_seconds: 20 });
    expect([run.status, run.cost.credits_charged]).toEqual(['succeeded', PRICE]);
    expect(run.output).toBeTruthy();
    expect(before - (await available(sdk))).toBe(PRICE);
  });

  it('a slow run is followed to its end and charged for its records', async () => {
    const sdk = client();
    const before = await available(sdk);
    const started = await sdk.tools.runs.start({ ...JOBS, wait_seconds: 0 });
    const ended = await sdk.tools.runs.wait(started.run_id);
    expect(['queued', 'running']).toContain(started.status);
    expect([ended.status, ended.units, ended.cost.credits_charged]).toEqual(['succeeded', 3, PRICE]);
    expect(before - (await available(sdk))).toBe(PRICE);
  });

  it('a start with the same key answers the same run uncharged', async () => {
    const sdk = client();
    const before = await available(sdk);
    const idempotencyKey = key('replay');
    const first = await sdk.tools.runs.start({ ...PRODUCT, wait_seconds: 20 }, { idempotencyKey });
    const again = await sdk.tools.runs.start({ ...PRODUCT, wait_seconds: 20 }, { idempotencyKey });
    expect([again.run_id, again.replayed]).toEqual([first.run_id, true]);
    expect(before - (await available(sdk))).toBe(PRICE);
  });

  it('a start whose answer was lost is repeated and answers the run it started', async () => {
    const sdk = client();
    const before = await available(sdk);
    await arm('/tools/v1/runs', 502, 1, { forward: true });
    const behindTheGateway = client({ baseUrl: setting('SPROUTSDATA_E2E_FAULT_URL') });
    const run = await behindTheGateway.tools.runs.start({ ...PRODUCT, wait_seconds: 20 });
    expect([run.status, run.replayed]).toEqual(['succeeded', true]);
    expect(before - (await available(sdk))).toBe(PRICE);
  });

  it('a cancelled and a fruitless run are free', async () => {
    const sdk = client();
    const before = await available(sdk);
    const started = await sdk.tools.runs.start({ ...JOBS, wait_seconds: 0 });
    await sdk.tools.runs.cancel(started.run_id);
    const cancelled = await sdk.tools.runs.wait(started.run_id);
    const nothing = await sdk.tools.runs.start({ ...NO_MATCH, wait_seconds: 20 });
    expect([cancelled.status, nothing.status]).toEqual(['cancelled', 'no_match']);
    expect(await available(sdk)).toBe(before);
  });

  it('runs are listed page by page', async () => {
    const sdk = client();
    await sdk.tools.runs.start({ ...PRODUCT, wait_seconds: 20 });
    await sdk.tools.runs.start({ ...NO_MATCH, wait_seconds: 20 });
    const page = await sdk.tools.runs.list({ limit: 1 });
    const walked = [];
    for await (const run of sdk.tools.runs.iterList({ limit: 1, maxResults: 2 })) walked.push(run);
    expect(page.items).toHaveLength(1);
    expect(page.next_cursor).toBeTruthy();
    expect(walked.map((run) => run.run_id).slice(0, 1)).toEqual([page.items[0]?.run_id]);
    expect(walked).toHaveLength(2);
  });

  it('an unpriced tool and a key without the scope are refused', async () => {
    const unpriced = await client().tools.runs.start(UNPRICED).catch((err: unknown) => err);
    const searchOnly = client({ key: setting('SPROUTSDATA_E2E_SEARCH_ONLY_KEY') });
    expect(unpriced).toBeInstanceOf(FeatureNotAvailableError);
    expect((unpriced as FeatureNotAvailableError).code).toBe('tools.not_priced');
    await expect(searchOnly.tools.runs.start(PRODUCT)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
