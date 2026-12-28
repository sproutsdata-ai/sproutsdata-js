/**
 * What a caller does with an answer that the schema cannot say: how to look a search row up
 * again, a category's total without double counting, and a lookup's rows by value. Pure
 * functions over the answers; each mirrors a method on sproutsdata-py's models.
 */

import { creditsToMilli, usdToMilli } from '../core/money.js';
import { asRecords, type AnyRecord, type RecordTypes } from '../core/records.js';
import type * as W from '../generated/wire.js';
import { isBlank } from '../requests/build.js';
import type { LookupRef } from '../types/index.js';

const DOCUMENT_ID_PREFIX = 'd1_';
/** The `by` each document category's lookup takes a search row's `d1_...` id with. */
const DOCUMENT_BY: Readonly<Record<string, LookupRef['by']>> = {
  // Patents, trends and academic reports are looked up by id; their `by` (`auto` or `id`) may be left out.
  patent: undefined,
  trend: undefined,
  academic_report: undefined,
  news_article: 'id',
  market_report: 'id',
  funding_round: 'id',
  job_opening: 'id',
};

/**
 * How to look a search row up in `client.entities`, or `undefined` when it cannot be. The API's
 * own `lookup_ref` is used when the row carries it; a row without one (a row narrowed by `fields`
 * drops it) is read the same way the API would. A company
 * by its domain, else its LinkedIn page; a person by their LinkedIn URL; a document by its `d1_...`
 * id, which the lookups accept as an id. A company or person row with neither has nothing a lookup
 * takes: a company's `id` is its sealed reference, which the org chart takes as `company_ref` but
 * no lookup resolves, and a person's is a one-way hash of the record. Project `domain` and
 * `linkedin_url` (`fields`) to keep a row lookable.
 */
export function lookupRef(hit: W.SearchHit): LookupRef | undefined {
  return servedRef(hit) ?? readRef(hit);
}

/** The API's own `lookup_ref`; documents keep their own `by` rule (left out on patents, trends, papers, whose lookup reads an id by default). */
function servedRef(hit: W.SearchHit): LookupRef | undefined {
  // Typed as always there, but an answer from before the field existed has none: `!` covers both.
  const served = hit.lookup_ref;
  if (!served) return undefined;
  if (hit.category in DOCUMENT_BY) return { category: hit.category, by: DOCUMENT_BY[hit.category], value: served.id };
  return served.by === 'domain' || served.by === 'li_url' ? { category: hit.category, by: served.by, value: served.id } : undefined;
}

/** A row without `lookup_ref`, read the way the API would. */
function readRef(hit: W.SearchHit): LookupRef | undefined {
  const domain = hit['domain'];
  if (hit.category === 'company' && typeof domain === 'string' && !isBlank(domain)) return { category: hit.category, by: 'domain', value: domain };
  if (hit.category === 'company' || hit.category === 'person') {
    const url = hit['linkedin_url'];
    return typeof url === 'string' && !isBlank(url) ? { category: hit.category, by: 'li_url', value: url } : undefined;
  }
  if (!(hit.category in DOCUMENT_BY) || !hit.id.startsWith(DOCUMENT_ID_PREFIX)) return undefined;
  return { category: hit.category, by: DOCUMENT_BY[hit.category], value: hit.id };
}

/**
 * How many records of `category` the index holds, summed over its segments. People's ties to
 * institutions (`affiliations`) are left out: they are rows about people, not people.
 */
export function totalFor(coverage: W.CoverageResponse, category: string): number {
  return coverage.segments.filter((s) => s.category === category && s.name !== 'affiliations').reduce((sum, s) => sum + s.total, 0);
}

/** A lookup's row for `value` as it was sent, or `undefined` if it was not sent. */
export function entityHit(answer: W.EntitiesEnvelope, value: string): W.EntityHit | undefined {
  return answer.results.find((hit) => hit.id === value);
}

/** The values a lookup sent that matched no record, in the order the answer lists them. */
export function missingValues(answer: W.EntitiesEnvelope): string[] {
  return answer.results.filter((hit) => !hit.found).map((hit) => hit.id);
}

/**
 * A lookup row's matches as its category's record type, each flexible list made a list. A row
 * whose category is known to the compiler gets that record type; any other, the union.
 */
export function recordsOf<C extends keyof RecordTypes>(hit: W.EntityHit & { readonly category: C }): RecordTypes[C][];
export function recordsOf(hit: W.EntityHit): AnyRecord[];
export function recordsOf(hit: W.EntityHit): AnyRecord[] {
  return asRecords(hit.category, hit.matches);
}

/** A wallet's (or the balance's) `available_usd` in milli-cents, or its old credit figure when the dollar one is absent. */
function availableMilli(wallet: { readonly available: number }): bigint {
  const usd: unknown = Reflect.get(wallet, 'available_usd');
  return typeof usd === 'string' ? usdToMilli(usd) : creditsToMilli(wallet.available);
}

/** Whose work is paid for: the platform's calls, a Tools run, or enrichment (lookups and jobs). */
type Spender = 'platform' | 'tools' | 'enrichment';

/**
 * The free wallet `spender`'s work may spend, before the paid one: Tools runs and, since
 * 28 Dec 2026, enrichment spend the free marketplace balance; every other call the free platform one.
 */
function freeWallet<T>(wallets: { readonly free_platform: T; readonly free_marketplace: T }, spender: Spender): T {
  return spender === 'tools' || spender === 'enrichment' ? wallets.free_marketplace : wallets.free_platform;
}

/**
 * Whether `usd` US dollars (a decimal string such as `'0.05'`, compared exactly, never as a float)
 * can be spent now on `spender`'s work: compared with what the wallets that work may draw on have
 * available (their balance, less what is reserved and any debt). The platform's calls (search,
 * lookups, look-alikes, org charts, relationships, agent runs) spend the free platform balance, then
 * the paid balance (`global`); Tools runs (`'tools'`) and enrichment (`'enrichment'`) the free
 * marketplace balance, then the paid balance. Neither spends the other's free balance, so the total
 * `available_usd` can be more than either may spend. A balance without `wallets` is compared with
 * `available_usd`.
 *
 * @throws {ClientValidationError} `usd` is not a decimal string with at most five decimal places.
 */
export function canAffordUsd(balance: W.CreditsOut, usd: string, spender: Spender = 'platform'): boolean {
  const wanted = usdToMilli(usd);
  // Typed as always there, but an answer from before the wallets has none.
  const given: unknown = Reflect.get(balance, 'wallets');
  if (typeof given !== 'object' || given === null) return availableMilli(balance) >= wanted;
  const { wallets } = balance;
  return availableMilli(freeWallet(wallets, spender)) + availableMilli(wallets.global) >= wanted;
}

/**
 * @deprecated Use `canAffordUsd` (one old credit is one cent). Whether `credits` can be spent now on
 * `spender`'s work, compared with the old credit figures.
 */
export function canAfford(balance: W.CreditsOut, credits: number, spender: Spender = 'platform'): boolean {
  // Typed as always there, but an answer from before the wallets has none.
  const given: unknown = Reflect.get(balance, 'wallets');
  if (typeof given !== 'object' || given === null) return balance.available >= credits;
  const { wallets } = balance;
  return freeWallet(wallets, spender).available + wallets.global.available >= credits;
}
