/**
 * Enrichment live: jobs, lookups and their refusals through the real backend and ledger.
 *
 * The stack's fake enrichment service answers by its inputs (sproutsdata-py
 * `e2e/fake_enrichment.py`): a name with `MISSING` is not found, a LinkedIn URL with `CACHED`
 * is already held (and free), an `external_id` with `SLOW` outlasts a lookup, and the cursor
 * `e2e-expired` reads rows that are no longer kept. Prices are the backend's defaults: an
 * email 1 credit, a phone number 9.
 */

import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ClientValidationError, ConflictError, InsufficientFundsError, InvalidRequestError, NotFoundError, PermissionDeniedError, ResultsExpiredError } from '../../src/core/errors.js';
import { usdToMilli } from '../../src/core/money.js';
import { canAffordUsd } from '../../src/resources/helpers.js';
import { collect } from '../support/rig.js';
import { client, raw, setting, STACK } from './stack.js';

const ADA = { full_name: 'Ada Example', company_domain: 'example-1.de', external_id: 'row-1' };
const FOUND = [ADA, { linkedin_url: 'https://www.linkedin.com/in/e2e-cached', external_id: 'CACHED_2' }];
const MISSED = { full_name: 'MISSING Person', company_domain: 'example-3.de' };
const QUICK = { pollIntervalMs: 100 };

describe.skipIf(STACK === undefined)('enrichment, live', () => {
  it('a job from start to its rows is charged for the values found', async () => {
    const sdk = client();
    const handle = await sdk.enrichment.create({ items: [...FOUND, MISSED], fields: ['EMAIL', 'PHONE'], name: 'e2e' });
    const job = await sdk.enrichment.wait(handle.job_id, QUICK);
    const rows = await collect(sdk.enrichment.iterResults(handle.job_id));
    const listed = await sdk.enrichment.list({ limit: 100 });
    // The engine ends a batch with a miss `completed_with_errors`; it reads `completed`.
    expect(job.status).toBe('completed');
    // Each value found live at its field's price, the cached ones and the misses free.
    expect([job.credits_charged, job.credits_used, job.values_found]).toEqual([10, 10, 2]);
    expect(rows.map((row) => row.credits)).toEqual([10, 0, 0]);
    expect(rows.map((row) => row.values_found)).toEqual([2, 0, 0]);
    expect(rows.map((row) => row.outcome)).toEqual(['found', 'found', 'not_found']);
    const summary = listed.results.find((j) => j.job_id === handle.job_id);
    expect([summary?.status, summary?.values_found]).toEqual(['completed', 2]);
  });

  it('a lookup answers in the call, and one that did not finish becomes a job', async () => {
    const sdk = client();
    const found = await sdk.enrichment.lookup({ items: [ADA, MISSED], fields: ['EMAIL'] });
    const cut = await sdk.enrichment.lookup({ items: [{ ...ADA, external_id: 'SLOW_1' }], fields: ['EMAIL'] });
    const ended = await sdk.enrichment.wait(cut.job_id, QUICK);
    expect(found.complete).toBe(true);
    expect(found.results.map((row) => row.outcome)).toEqual(['found', 'not_found']);
    // The engine's reason, mapped; a found value's (which names its vendor) is never sent.
    expect(found.results.map((row) => row.fields['EMAIL']?.reason ?? null)).toEqual([null, 'not_found']);
    expect(found.meta.credits_charged).toBe(1); // the miss is free
    expect([found.values_found, found.results.map((row) => row.values_found)]).toEqual([1, [1, 0]]);
    expect(cut.complete).toBe(false);
    expect(ended.status).toBe('completed');
  });

  it('a key replays its job and refuses another body', async () => {
    const sdk = client();
    const idempotencyKey = `e2e-replay-${randomUUID().slice(0, 8)}`;
    const first = await sdk.enrichment.create({ items: FOUND, fields: ['EMAIL'] }, { idempotencyKey });
    const again = await sdk.enrichment.create({ items: FOUND, fields: ['EMAIL'] }, { idempotencyKey });
    expect(again.job_id).toBe(first.job_id);
    expect(again.reused).toBe(true);
    await expect(sdk.enrichment.create({ items: FOUND, fields: ['PHONE'] }, { idempotencyKey })).rejects.toBeInstanceOf(ConflictError);
  });

  it('a job is cancelled, and cancelling it again reads it', async () => {
    const sdk = client();
    const handle = await sdk.enrichment.create({ entity: 'accounts', items: [{ company_name: 'Example 9' }], fields: ['DOMAIN'] });
    expect((await sdk.enrichment.cancel(handle.job_id)).status).toBe('cancelled');
    expect((await sdk.enrichment.cancel(handle.job_id)).status).toBe('cancelled');
  });

  it("expired rows, an unknown job and a local refusal are the server's", async () => {
    const sdk = client();
    const handle = await sdk.enrichment.create({ items: [ADA], fields: ['EMAIL'] });
    await expect(sdk.enrichment.results(handle.job_id, { cursor: 'e2e-expired' })).rejects.toBeInstanceOf(ResultsExpiredError);
    const missing = await sdk.enrichment.retrieve(randomUUID()).catch((err: unknown) => err);
    expect(missing).toBeInstanceOf(NotFoundError);
    expect((missing as NotFoundError).code).toBe('enrichment.job_not_found');
    const wrong = { entity: 'accounts', items: [{ company_name: 'A' }], fields: ['EMAIL'] } as const;
    await expect(sdk.enrichment.lookup(wrong)).rejects.toThrow(ClientValidationError);
    await expect(sdk.enrichment.lookup(wrong)).rejects.toThrow('accounts are enriched for');
    expect((await raw('POST', '/v1/enrichment/lookups', wrong)).status).toBe(422);
  });

  it('enrichment spends the free marketplace and paid balances, never the free platform one', async () => {
    // The free workspace holds its sign-up credits only, split by the ledger's default: 80% free
    // platform, 20% free marketplace. Since 28 Dec 2026 enrichment spends free marketplace, then
    // paid; search spends free platform, then paid.
    const sdk = client();
    const balance = await sdk.balance.retrieve(); // also what the backend last knew
    const wallets = balance.wallets;
    const available = (wallet: { readonly available_usd?: string | null }) => usdToMilli(wallet.available_usd ?? '0');
    const mayEnrich = available(wallets.free_marketplace) + available(wallets.global);
    const maySearch = available(wallets.free_platform) + available(wallets.global);
    expect(maySearch > mayEnrich && mayEnrich > 0n).toBe(true);

    // An email and a phone number are $0.10 a row: one row more than enrichment may pay for.
    const fields = ['EMAIL', 'PHONE'] as const;
    const rows = Number(mayEnrich / usdToMilli('0.10')) + 1;
    const quote = await sdk.balance.quote({ operation: 'enrichment', rows, fields });
    if (quote.usd === null) throw new Error('the quote has no price in dollars');
    const price = usdToMilli(quote.usd);
    expect(mayEnrich < price && price <= maySearch).toBe(true);
    expect(quote.covered).toBe(false);
    expect(usdToMilli(quote.available_usd ?? '')).toBe(mayEnrich);
    expect(canAffordUsd(balance, quote.usd, 'enrichment')).toBe(false);
    expect(canAffordUsd(balance, quote.usd)).toBe(true); // what search may spend would cover it

    const items = Array.from({ length: rows }, (_, i) => ({ full_name: `Ada Example ${String(i)}`, company_domain: `example-${String(i)}.de` }));
    const refused = await sdk.enrichment.create({ items, fields, name: 'e2e' }).catch((err: unknown) => err);
    expect(refused).toBeInstanceOf(InsufficientFundsError);
    const { requiredUsd, availableUsd } = refused as InsufficientFundsError;
    expect([usdToMilli(requiredUsd ?? ''), usdToMilli(availableUsd ?? '')]).toEqual([price, mayEnrich]);
    const after = await sdk.balance.retrieve();
    expect(after.available_usd).toBe(balance.available_usd); // refused before anything was held
  });

  it('a key with the default scopes cannot enrich', async () => {
    const sdk = client({ key: setting('SPROUTSDATA_E2E_DEFAULT_SCOPES_KEY') });
    await expect(sdk.enrichment.lookup({ items: [ADA], fields: ['EMAIL'] })).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('a quote holds every value asked for at its price, up to a job\'s most', async () => {
    const fields = ['EMAIL', 'PHONE'] as const;
    const quote = await client().balance.quote({ operation: 'enrichment', rows: 4, fields });
    expect(quote.basis).toBe('values_up_to');
    expect(quote.credits).toBe(40);
    const over = client().balance.quote({ operation: 'enrichment', rows: 10_000, fields });
    await expect(over).rejects.toThrow(InvalidRequestError);
    await expect(over).rejects.toThrow(/holds at most 30,000/);
  });
});
