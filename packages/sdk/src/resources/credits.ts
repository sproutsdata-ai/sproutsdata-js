/** The workspace's balance in US dollars, the ledger behind it, and what a call would cost. Free. */

import type { RequestOptions } from '../core/transport.js';
import type * as W from '../generated/wire.js';
import { quoteBody } from '../requests/credits.js';
import { ledgerQuery } from '../requests/history.js';
import type { PageOptions, PageParams } from '../types/index.js';
import { Resource } from './resource.js';

/** The workspace's balance, its ledger, and quotes, in US dollars (`client.balance`; `client.credits` is deprecated). */
export class Balance extends Resource {
  /**
   * The balance in US dollars, each an exact decimal string: `balance_usd`, `reserved_usd` (held
   * for runs), `available_usd`, `debt_usd`; and `status`. `wallets` holds the three wallets the
   * totals add up: `global` (the paid balance), `free_platform` and `free_marketplace`.
   * `canAffordUsd(balance, '0.05')` compares an amount with what the platform's calls may spend
   * (the free platform and paid balances; `canAffordUsd(balance, '0.05', 'tools')` for a Tools
   * run and `'enrichment'` for enrichment: the free marketplace and paid balances). A `frozen`
   * wallet spends nothing until SproutsData unfreezes it; a billed call then throws
   * `WalletFrozenError`. `stale` says the balance was read from a cache while the ledger was
   * unreachable. The credit figures (`balance`, `available`, ...; one credit is one cent) are
   * still sent, and are deprecated.
   */
  async retrieve(options?: RequestOptions): Promise<W.CreditsOut> {
    return this.json('creditsRetrieve', {}, options);
  }

  /**
   * What a call would cost, from the live price list. Holds nothing and costs nothing, and the
   * arithmetic is the meter's own, so the charge that follows matches the quote while the price
   * list is unchanged. `operation` is `search`, `search_auto` (an `auto` search), `similar`,
   * `relationships`, `institutions`, `lookup`, `org_chart`, `agent_run` or `enrichment`; `rows`
   * the rows on the page (up to 100), records found for `lookup` (up to 1,000) or the records to
   * enrich (up to 10,000), default 10; `start` the rows of the same search already paid for;
   * `effort` is required for `agent_run` and refused otherwise (`auto` quotes what it holds:
   * `basis` `run_up_to`); `marketplace` is for `agent_run` only and adds `marketplace_budget_usd`, the
   * most the run's live sources may cost on top of `usd` (`covered` counts both); `fields` is for `enrichment` only, the fields asked of each record, each
   * at its own price (a phone number costs more than an email): what a job holds, `basis`
   * `values_up_to`, and only values newly found are charged. `usd` is the price in US dollars, an
   * exact decimal string (a page of search can cost a fraction of a cent: `"0.00595"`); `credits`
   * is the deprecated figure. `available_usd` and `covered` come from a balance read moments ago,
   * and are `null` when there is none.
   *
   * @throws {ClientValidationError} `effort` missing for `agent_run` or given for another
   *   operation, `marketplace` or `fields` given for another operation, `fields` repeated, or more rows than a page
   *   holds, a lookup takes or a job takes. Nothing is sent.
   * @throws {InvalidRequestError} an enrichment quote over the $300 a job may hold.
   */
  async quote(params: W.QuoteIn, options?: RequestOptions): Promise<W.QuoteOut> {
    return this.json('creditsQuote', { body: quoteBody('credits.quote', params) }, options);
  }

  /**
   * One page of the ledger, newest first: each row's `kind` (`charge`, `grant`, ...), a signed
   * `amount_usd` (negative for a charge), `balance_after_usd`, and the `action` or `source` behind
   * it. The old `credits` and `balance_after` are still sent, and are deprecated.
   */
  async transactions(params: PageParams = {}, options?: RequestOptions): Promise<W.TransactionsOut> {
    return this.json('creditsTransactions', { query: ledgerQuery(params) }, options);
  }

  /** Every ledger row, page after page, newest first. */
  iterTransactions(params: Omit<PageParams, 'cursor'> & PageOptions = {}, options?: RequestOptions): AsyncGenerator<W.TransactionOut, void, undefined> {
    const { maxResults, ...query } = params;
    return this.rows('creditsTransactions', { query: ledgerQuery(query) }, (page) => page.results, options, maxResults);
  }
}

/** @deprecated Renamed `Balance`; this is the same class. */
export const Credits: typeof Balance = Balance;
/** @deprecated Renamed `Balance`; this is the same class. */
export type Credits = Balance;
