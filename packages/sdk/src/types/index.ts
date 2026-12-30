/**
 * The public type names: every type the spec defines (generated, `generated/wire.ts`), and the
 * few the SDK adds, the parameters of its methods. Request shapes come from the spec alone;
 * a parameter type only picks, renames or makes optional what the spec says.
 */

import type { OperationMap } from '../generated/operations.js';
import type * as W from '../generated/wire.js';

export type * from '../generated/wire.js';
export type { RateLimitInfo } from './rate-limit.js';

/** The workspace's balance (`client.balance.retrieve()`): the API's `CreditsOut`, by its new name. */
export type BalanceOut = W.CreditsOut;

/** An export answered at once: its CSV text, and what the answer said about it (`undefined` where it did not say). */
export interface ExportFile {
  readonly kind: 'file';
  /** The CSV text, the byte-order mark removed. */
  readonly csv: string;
  /**
   * What making the file cost, in US dollars as an exact decimal string (`X-Charged-USD`): each record shown
   * whole that the workspace had not unlocked in the last 90 days, at the lookup price (card fields are free).
   * An export too big to answer at once is an `ExportJob` instead, charged when its file is ready. Read from the
   * old credit header (one credit is one cent) when the dollar one is not sent.
   */
  readonly chargedUsd: string | undefined;
  /** @deprecated Use `chargedUsd`. What making the file cost, in old credits. */
  readonly creditsCharged: number | undefined;
  /** `'unlocked'` (whole records: a workspace that has added funds, calling with `dsp.entities.read`) or `'free'` (the search-row fields). */
  readonly fieldTier: string | undefined;
  /** The rows in the file. */
  readonly rows: number | undefined;
  /** The records left out (on the Do-Not-Contact list). */
  readonly skipped: number | undefined;
}

/** An export running server-side: `exports.wait(job.job_id)`, then `exports.download`. */
export interface ExportJob {
  readonly kind: 'job';
  readonly job: W.ExportJobView;
}

/** An export's answer: the CSV at once (200), or a job to wait for (202). */
export type ExportResult = ExportFile | ExportJob;

/** A company or person search. `category` defaults to `company`. */
export type EntitySearchParams = Omit<W.EntitySearchRequest, 'category'> & { readonly category?: 'company' | 'person' };

/** A search with the category left to the question: `query` and paging, `auto` mode, and `marketplace` for live public data. */
export type AutoSearchParams = W.AutoSearchRequest & { readonly category: 'auto' };

/** A document category's search: its own `filters` and `sort`, typed per category. */
export type DocumentSearchParams =
  | W.PatentSearchRequest
  | W.AcademicReportSearchRequest
  | W.NewsSearchRequest
  | W.MarketReportSearchRequest
  | W.TrendSearchRequest
  | W.FundingSearchRequest
  | W.JobOpeningSearchRequest;

/** What `search` takes: the body of `POST /v1/search`, with `category` defaulting to `company`. */
export type SearchParams = EntitySearchParams | AutoSearchParams | DocumentSearchParams;

/** How far a walk over pages goes. */
export interface PageOptions {
  /** Stop after this many rows (the last page asks only for the rows still wanted). */
  readonly maxResults?: number;
}

/** What `iterSearch` takes: `search`'s parameters with no cursor (the walk follows it), and how far to go. */
export type IterSearchParams = DistributiveOmit<SearchParams, 'cursor'> & PageOptions;

/** A look-alike company: a domain as a bare string, or an anchor. */
export type AnchorParam = string | W.Anchor;

/** What `similar` takes: the body of `POST /v1/similar`, with bare-string anchors allowed. */
export type SimilarParams = Omit<W.SimilarRequest, 'anchors'> & { readonly anchors: readonly AnchorParam[] };

/** What `iterSimilar` takes. */
export type IterSimilarParams = Omit<SimilarParams, 'cursor'> & PageOptions;

/** One page of a filter's values. */
export interface FilterValuesParams {
  /** Only values containing this, ignoring case (1 to 200 characters). */
  readonly search?: string;
  /** The page, from 1. */
  readonly page?: number;
  /** One parent's children, for the two-level filters (`industry`). */
  readonly parent?: string;
  /** One level of a two-level filter. */
  readonly level?: W.FilterLevelInput;
}

/** One page of a document filter's values. */
export type DocumentFilterValuesParams = Pick<FilterValuesParams, 'search' | 'page'>;

/** Which coverage to report. */
export interface CoverageParams {
  readonly category?: W.ResultCategoryInput;
  readonly segment?: W.CoverageSegmentNameInput;
}

/** Fields to keep in each record, applied by the SDK (company and person lookups take none). */
export interface ProjectionParams {
  /** Only these fields of each record, and its `id`, and how it matched. */
  readonly fields?: readonly string[];
}

/** A company lookup. `by` defaults to `auto`; `null` sends none (internal record ids). */
export type CompanyLookupParams = Omit<W.CompanyLookup, 'by'> & ProjectionParams & { readonly by?: W.CompanyBy | null };

/** A person lookup. `by` defaults to `auto`; `null` sends none (internal record ids). */
export type PersonLookupParams = Omit<W.PersonLookup, 'by'> & ProjectionParams & { readonly by?: W.PersonBy | null };

/** An effort tier by the name it had before: still accepted, sent as its new name. */
export type LegacyEffort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

/** What `runs.create` takes: the body of `POST /v1/agents/runs`, with an earlier effort name accepted. */
export type RunCreateParams = Omit<W.RunRequest, 'effort'> & { readonly effort?: W.Effort | LegacyEffort };

/** `tools.groups`: the catalog's groups, narrowed by `category` or words (`q`). */
export type ToolGroupsParams = OperationMap['toolsGroups']['query'];

/** `tools.list`: the catalog's tools, narrowed by `category`, `group` or words (`q`, best first). */
export type ToolListParams = OperationMap['toolsList']['query'];

/** `tools.runs.start`: the tool's id (`<area>/<name>`), its `input`, and how long the API waits. */
export type ToolRunStartParams = W.ToolRunRequest;

/** `tools.runs.list`: the runs this key may read, by `tool` and `status` (one, or several separated by commas), a page at a time. */
export type ToolRunsParams = OperationMap['toolsRuns']['query'];

/** A page of a cursor-paged list. */
export interface PageParams {
  /** Rows per page, 1 to 100. */
  readonly limit?: number;
  /** `next_cursor` of the previous page. */
  readonly cursor?: string;
}

/** How a `wait` polls, and gives up. */
export interface WaitOptions {
  /**
   * Milliseconds before the second poll (runs 3,000, exports and enrichment jobs 2,000); each
   * later wait is half again longer, to 15 s for runs, 10 s for exports and 30 s for enrichment
   * jobs. A positive number: anything else throws `ClientValidationError` before the first poll.
   */
  readonly pollIntervalMs?: number;
  /**
   * Give up after this long: by default as long as the work can take at the API (an agent run
   * 6,600,000 ms, an enrichment job 23,400,000, a Tools run 7,800,000, an export 900,000); `null`
   * waits for as long as it takes. Zero or more: anything else throws `ClientValidationError`.
   */
  readonly maxWaitMs?: number | null;
}

/** How to fetch a search row again with `client.entities`: pass `ids: [value]`, and `by` when set. */
export interface LookupRef {
  readonly category: W.ResultCategory;
  /** `undefined`: the category's lookup reads ids by default, so none is needed (patents, trends, academic reports). */
  readonly by: 'domain' | 'li_url' | 'id' | undefined;
  readonly value: string;
}

/** A company named for the org chart, and how its people are counted. */
export type OrgChartParams = W.OrgChartRequest;

/** What `searchExport` takes: the rows, and the request id of the search they came from. */
export type SearchExportParams = W.SearchExportRequest;

/** A page of the workspace's enrichment jobs. */
export interface EnrichmentListParams extends PageParams {
  /** Only jobs in this state. */
  readonly status?: W.EnrichmentJobStatusInput;
}

/** A page of an enrichment job's rows. */
export interface EnrichmentResultsParams {
  /** Rows per page, 1 to 500. */
  readonly limit?: number;
  /** `next_cursor` of the previous page. */
  readonly cursor?: string;
}

/**
 * A time window: each bound a `Date` (sent as its instant) or an ISO 8601 string (sent as is).
 * A bare date as `to` (`'2026-11-30'`) covers that whole day, as the API reads it; a `Date` is
 * an instant, so `to: new Date('2026-11-30')` stops at that day's midnight, UTC.
 */
export interface TimeWindow {
  readonly from?: Date | string;
  /** The latest call (exclusive); a bare date (`YYYY-MM-DD`) covers that whole day. */
  readonly to?: Date | string;
}

/** A page of the usage history. */
export interface HistoryParams extends PageParams, TimeWindow {
  /** One action only (`dsp.search.fast`, ...): the server keeps the last of several. */
  readonly action_type?: string;
}

/** What `feedback.create` takes: the body of `POST /v1/feedback`. */
export type ReportParams = W.ReportRequest;

/** What `feedback.votes.cast` takes: the body of `PUT /v1/feedback/votes`. */
export type VoteParams = W.VoteRequest;

/** `Omit` over each member of a union. */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
