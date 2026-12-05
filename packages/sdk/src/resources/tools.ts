/**
 * Tools: ready-made data tools, each run by its id (`<area>/<name>`) with its own input. Reading
 * the catalog and quoting are free; a run is charged only when it succeeds, at the tool's `price`
 * per 10 records it returns (`per_10_records`) or per call (`per_call`).
 */

import type { RequestOptions, Transport } from '../core/transport.js';
import { waitFor } from '../core/wait.js';
import { DEFAULTS } from '../generated/defaults.js';
import type * as W from '../generated/wire.js';
import { quoteBody, runBody, runsQuery, SETTLED, toolPath } from '../requests/tools.js';
import type { PageOptions, ToolGroupsParams, ToolListParams, ToolRunsParams, ToolRunStartParams, WaitOptions } from '../types/index.js';
import { Resource } from './resource.js';

const PACE = DEFAULTS.toolsRunWait;

/** The catalog of data tools, and what a run of one costs. */
export class Tools extends Resource {
  readonly #runs: ToolRuns;

  constructor(transport: Transport) {
    super(transport);
    this.#runs = new ToolRuns(transport);
  }

  /** Start a tool's run, follow it, read and cancel it. */
  get runs(): ToolRuns {
    return this.#runs;
  }

  /** The catalog's categories, each with how many tools it holds. Free. */
  async categories(options?: RequestOptions): Promise<W.ToolCategoryList> {
    return this.json('toolsCategories', {}, options);
  }

  /** The catalog's groups of tools (a source's tools), each with its cheapest price. Free. */
  async groups(params: ToolGroupsParams = {}, options?: RequestOptions): Promise<W.ToolGroupList> {
    return this.json('toolsGroups', { query: params }, options);
  }

  /** One group and its tools, each priced. Free. */
  async group(slug: string, options?: RequestOptions): Promise<W.ToolGroupDetail> {
    return this.json('toolsGroup', { path: { slug } }, options);
  }

  /**
   * The catalog's tools, each with its `price` and whether it can run. Free. Without `q`, every
   * tool; with `q`, the best matches (50 unless `limit` says). `total` above `count` means the
   * list was cut.
   */
  async list(params: ToolListParams = {}, options?: RequestOptions): Promise<W.ToolList> {
    return this.json('toolsList', { query: params }, options);
  }

  /**
   * One tool in full: its `input_schema`, `output_schema`, an example and its price. Free. A
   * retired, paused or hidden tool still answers, with its `status` and `alternatives`.
   *
   * @throws {ClientValidationError} `tool` is not an id (`<area>/<name>`); nothing was sent.
   * @throws {NotFoundError} No tool has that id.
   */
  async retrieve(tool: string, options?: RequestOptions): Promise<W.ToolDetail> {
    return this.json('toolsDetail', { path: toolPath('tools.retrieve', tool) }, options);
  }

  /**
   * What a run of `tool` with `input` would cost, before it runs. Free; nothing runs.
   * `max_credits` is what the run would hold, and the most it can be charged; `runnable` false
   * means the tool cannot run, and `not_runnable_reason` says why (`not_priced`, or
   * `unavailable`: retired, paused or switched off).
   *
   * @throws {ClientValidationError} `tool` is not an id; nothing was sent.
   * @throws {InvalidRequestError} `input` does not match the tool's `input_schema`
   *   (`tools.input_invalid`; each problem in `err.extra.errors`).
   */
  async quote(tool: string, input?: Readonly<Record<string, unknown>>, options?: RequestOptions): Promise<W.ToolQuote> {
    return this.json('toolsQuote', { path: toolPath('tools.quote', tool), body: quoteBody(input) }, options);
  }
}

/** A tool's runs: start one, follow it to its end, read or cancel it, list them. */
export class ToolRuns extends Resource {
  /**
   * Run `tool` once with `input`; the answer is the run, ended or still going. The API waits up
   * to `wait_seconds` (its default 10, at most 20) for the run to end: one that ends within it
   * answers ended (`succeeded`, `no_match` and so on), otherwise `queued` or `running`: follow it
   * with `wait`. The run holds credits for the most it can cost while it goes, and is charged only
   * if it succeeds.
   *
   * The start carries an `Idempotency-Key` (one is made unless `options.idempotencyKey` gives
   * one) and is repeated with it after an answer that may have been lost: the API answers the run
   * that key started (`replayed` true) for 24 hours, never a second, paid one.
   *
   * @throws {ClientValidationError} `tool` is not an id or `wait_seconds` is negative; nothing was sent.
   * @throws {InvalidRequestError} `input` does not match the tool's `input_schema`.
   * @throws {InsufficientCreditsError} Not enough credits to hold the run.
   * @throws {FeatureNotAvailableError} The tool cannot run (`tools.not_priced`, `tools.tool_disabled`). Never retried.
   * @throws {PermissionDeniedError} The key lacks `dsp.tools.write`.
   */
  async start(params: ToolRunStartParams, options?: RequestOptions): Promise<W.ToolRunResult> {
    return this.json('toolsStartRun', { body: runBody(params) }, options);
  }

  /**
   * A run as it stands, with its `output` once it has succeeded. Free. The first read of a run
   * that has ended settles it: its `cost` then says what it was charged, and `meta.credits_charged` too.
   */
  async retrieve(runId: string, options?: RequestOptions): Promise<W.ToolRunResult> {
    return this.json('toolsRun', { path: { run_id: runId } }, options);
  }

  /**
   * Stop a run; a cancelled run is not charged. Free. The answer may still read `queued` or
   * `running`: the run stops at its next step.
   *
   * @throws {ConflictError} The run had already ended (`tools.run_finished`).
   */
  async cancel(runId: string, options?: RequestOptions): Promise<W.ToolRunResult> {
    return this.json('toolsCancelRun', { path: { run_id: runId } }, options);
  }

  /** One page of the runs this key may read, newest first, without output. Free. */
  async list(params: ToolRunsParams = {}, options?: RequestOptions): Promise<W.ToolRunList> {
    return this.json('toolsRuns', { query: runsQuery(params) }, options);
  }

  /** Every run this key may read, page after page, newest first. Free. */
  iterList(params: Omit<ToolRunsParams, 'cursor'> & PageOptions = {}, options?: RequestOptions): AsyncGenerator<W.ToolRunResult, void, undefined> {
    const { maxResults, ...query } = params;
    return this.rows('toolsRuns', { query: runsQuery(query) }, (page) => page.items, options, maxResults);
  }

  /**
   * Poll `retrieve` until the run ends, which settles its charge, passing `options` to each poll.
   * A run that did not succeed (`no_match`, `failed`, `cancelled` and so on) is returned, not
   * thrown: it is an answer about the run, and it is not charged. A tool that lists records may
   * run up to two hours: pass `maxWaitMs: null` to wait for as long as it takes.
   *
   * @throws {WaitTimeoutError} The run had not ended in time. It goes on server-side;
   *   `error.last` is the last `ToolRunResult` seen.
   */
  async wait(runId: string, wait: WaitOptions = {}, options?: RequestOptions): Promise<W.ToolRunResult> {
    return waitFor(this.clock, {
      read: () => this.retrieve(runId, options),
      settled: (run) => SETTLED.has(run.status),
      stillGoing: (run, seconds) => `Run ${runId} was still ${run.status} after ${String(seconds)}s. It goes on server-side: call tools.runs.retrieve or tools.runs.wait again.`,
      pollIntervalMs: wait.pollIntervalMs ?? PACE.pollInitialMs,
      maxWaitMs: wait.maxWaitMs === undefined ? PACE.deadlineMs : wait.maxWaitMs,
      pollMultiplier: PACE.pollMultiplier,
      pollMaxMs: PACE.pollMaxMs,
      signal: options?.signal,
    });
  }
}
