/** `search` and `similar`, and the walks over their pages (`iterSearch`, `iterSimilar`). */

import type { RequestOptions } from '../core/transport.js';
import type * as W from '../generated/wire.js';
import { searchBody, similarBody } from '../requests/search.js';
import type { IterSearchParams, IterSimilarParams, SearchParams, SimilarParams } from '../types/index.js';
import { Resource } from './resource.js';

/** The index, searched by description (`search`) or by example (`similar`). */
export class Search extends Resource {
  /**
   * Search the index: one page of results. Billed by the rows a search delivers: page 1 opens a
   * search session and costs the price list's base, which covers its first rows; a later page
   * costs only the rows it adds beyond those (often nothing). Calling for page 1 again opens a
   * new session and is charged again; `meta.charged_usd` is what the page cost. A search
   * that may have reached the server without an answer is retried with the `Idempotency-Key` it
   * was sent with, so the server charges it once (a `marketplace` search is thrown instead).
   *
   * `category` defaults to `company`; `auto` lets the question pick it (and takes only `query`,
   * `mode`, `partial_matches`, `marketplace`, `fields`, `limit` and `cursor`). Document categories
   * take their own `filters` and `sort`.
   *
   * `marketplace: true` (with `auto` only, and off unless sent) answers a question none of
   * SproutsData's own data does (a product's price, reviews, a share price) with live public
   * data: each row holds its source's `record`, and the answer's `marketplace` names the source.
   * That answer costs $0.001 for picking the source and the source's Tools price for up to 10
   * records (`marketplace.charged_usd`, on top of `meta.charged_usd`); a source that finds
   * nothing is free. The key needs the `dsp.tools.write` scope. A call that may have run is
   * thrown, never repeated: a repeat could be charged again.
   *
   * @throws {ClientValidationError} The server would refuse these parameters (nothing is sent).
   * @throws {InsufficientFundsError} Not enough balance for the call.
   * @throws {CursorExpiredError} The cursor is older than 24 hours.
   * @throws {PermissionDeniedError} `marketplace` without the `dsp.tools.write` scope.
   * @throws {FeatureNotAvailableError} `marketplace` where the API does not offer it (501).
   */
  async search(params: SearchParams, options?: RequestOptions): Promise<W.SearchEnvelope> {
    return this.json('search', { body: searchBody(params) }, options);
  }

  /**
   * Every result of a search, page after page, as they are read. Pages follow `next_cursor`
   * until it is `null`, so a short page is never mistaken for the last. The walk is one search
   * session, billed as `search` says; with `maxResults`, the last page asks only for the rows
   * still wanted.
   *
   * @throws {PaginationDepthExceededError} The walk would go past 10,000 results.
   */
  iterSearch(params: IterSearchParams, options?: RequestOptions): AsyncGenerator<W.SearchHit, void, undefined> {
    const { maxResults, ...search } = params;
    return this.rows('search', { body: searchBody(search) }, (page) => page.results, options, maxResults);
  }

  /**
   * Companies like the ones named: one page. Billed by session, as `search` is. An anchor is a
   * domain as a bare string, or `{ value, by, weight }`; `combine: 'or'` finds companies like
   * any one anchor rather than all of them. `resolved_search.filters` reports the anchors.
   *
   * @throws {ClientValidationError} The server would refuse these parameters.
   */
  async similar(params: SimilarParams, options?: RequestOptions): Promise<W.SearchEnvelope> {
    return this.json('similar', { body: similarBody(params) }, options);
  }

  /** Every look-alike, page after page: one session, billed as `search` says. */
  iterSimilar(params: IterSimilarParams, options?: RequestOptions): AsyncGenerator<W.SearchHit, void, undefined> {
    const { maxResults, ...similar } = params;
    return this.rows('similar', { body: similarBody(similar) }, (page) => page.results, options, maxResults);
  }
}
