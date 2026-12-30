/** Agents: an agent run is a question worked through for minutes, with cited criteria. */

import type { ServerSentEvent } from '../core/sse.js';
import type { RequestOptions } from '../core/transport.js';
import { waitFor } from '../core/wait.js';
import { DEFAULTS } from '../generated/defaults.js';
import type * as W from '../generated/wire.js';
import { pageQuery, runBody, SETTLED } from '../requests/runs.js';
import type { PageOptions, PageParams, RunCreateParams, WaitOptions } from '../types/index.js';
import { Resource } from './resource.js';

const PACE = DEFAULTS.runWait;

/** Start a run, follow it, read its answer. */
export class Runs extends Resource {
  /**
   * Start a run. Answers at once with its id; the work goes on server-side. The run holds its
   * tier while it goes and is billed when it settles (`charged_usd` on the result). A cancel
   * before any of its rows were read is not charged; once rows were read while it ran
   * (`results` with `partial` true), a cancel is charged its tier, as if it had completed.
   *
   * `marketplace: true` lets the run use live public data SproutsData does not hold (app ratings,
   * reviews, company registers, share prices). Each source it runs is charged on top of the run,
   * from a budget held when it starts (`balance.quote` says how much); what is not used is
   * released. The result's `marketplace` lists the sources used, and a row's `sources` says where
   * each value came from.
   *
   * Every call starts a new run: the API reads no Idempotency-Key here (`options.idempotencyKey`
   * is refused), so a start is never repeated after it may have reached the API (a timeout, a
   * 500, the API's own 504). The error then says a run may have started: find it with `list`
   * before starting again.
   *
   * @throws {PermissionDeniedError} The key lacks the `dsp.agents.*` scopes (a key made with
   *   the default scopes has none), or `dsp.tools.write` for `marketplace`.
   * @throws {InsufficientFundsError} The balance does not cover the run and its budget.
   */
  async create(params: RunCreateParams, options?: RequestOptions): Promise<W.RunHandle> {
    return this.json('runsCreate', { body: runBody(params) }, options);
  }

  /**
   * One page of the workspace's runs, newest first. Free.
   *
   * @throws {FeatureNotAvailableError} The server cannot list runs yet (501).
   */
  async list(params: PageParams = {}, options?: RequestOptions): Promise<W.RunList> {
    return this.json('runsList', { query: pageQuery('runs.list', params) }, options);
  }

  /** Every run in the workspace, page after page, newest first. Free. */
  iterList(params: Omit<PageParams, 'cursor'> & PageOptions = {}, options?: RequestOptions): AsyncGenerator<W.RunListItem, void, undefined> {
    const { maxResults, ...query } = params;
    return this.rows('runsList', { query: pageQuery('runs.list', query) }, (page) => page.results, options, maxResults);
  }

  /**
   * A run as it stands: `status` (`pending`, `running`, `completed`, `failed`, `cancelled`),
   * `progress`, `summary`, `effort_ran` and cost. Free. `progress` says how far it has got
   * (`stage`, `percent`, `eta_seconds`, and the `rows` that `results` serves now); the run writes
   * a new one at most every 10 seconds.
   */
  async retrieve(runId: string, options?: RequestOptions): Promise<W.RunResult> {
    return this.json('runsRetrieve', { path: { run_id: runId } }, options);
  }

  /**
   * Stop a run. A run that had already finished stays finished (and charged). Free while none of
   * its rows were read; once rows were read while it ran, it is charged its tier, as if it had
   * completed (`charged_usd` on the answer).
   */
  async cancel(runId: string, options?: RequestOptions): Promise<W.RunResult> {
    return this.json('runsCancel', { path: { run_id: runId } }, options);
  }

  /**
   * Poll `retrieve` until the run settles (`completed`, `failed` or `cancelled`), passing
   * `options` to each poll. A failed or cancelled run is returned, not thrown.
   *
   * @throws {WaitTimeoutError} The run had not settled in time. It goes on server-side;
   *   `error.last` is the last `RunResult` seen.
   */
  async wait(runId: string, wait: WaitOptions = {}, options?: RequestOptions): Promise<W.RunResult> {
    return waitFor(this.clock, {
      read: () => this.retrieve(runId, options),
      settled: (run) => SETTLED.has(run.status),
      stillGoing: (run, seconds) => `Run ${runId} was still ${run.status} after ${String(seconds)}s. It goes on server-side: call runs.retrieve or runs.wait again.`,
      pollIntervalMs: wait.pollIntervalMs ?? PACE.pollInitialMs,
      maxWaitMs: wait.maxWaitMs === undefined ? PACE.deadlineMs : wait.maxWaitMs,
      pollMultiplier: PACE.pollMultiplier,
      pollMaxMs: PACE.pollMaxMs,
      signal: options?.signal,
    });
  }

  /**
   * A run's events as they happen, until the stream ends. The stream carries no closing frame,
   * so read the outcome with `retrieve` (or `wait`) afterwards. A stream that breaks throws
   * `APIConnectionError` with `lastEventId`: pass it back as `options.lastEventId` to resume
   * after the last event read. `progress` events carry what `retrieve`'s `progress` holds. A
   * run started before progress existed replays `rows.preliminary` events instead; a person
   * run's carry no preview.
   */
  events(runId: string, options?: RequestOptions): AsyncGenerator<ServerSentEvent, void, undefined> {
    return this.stream('runsEvents', { path: { run_id: runId } }, options);
  }

  /**
   * One page of a run's rows, with its `columns` filled in on each. Free in itself (a run is
   * billed when it settles). While the run goes, the page holds the rows checked and kept so far,
   * in the answer's final order, with `partial` true; their extra columns fill in at the end, so
   * read again from the start once the run has completed. `has_more` false then means no more
   * rows are kept yet, and `next_cursor` is where to read on from later: that read returns only
   * the rows kept since. Reading rows while the run goes makes a later cancel charged its tier.
   */
  async results(runId: string, params: PageParams = {}, options?: RequestOptions): Promise<W.RunResultsEnvelope> {
    return this.json('runsResults', { path: { run_id: runId }, query: pageQuery('runs.results', params) }, options);
  }

  /**
   * Every row of a run, page after page. Free. On a run still going, the walk ends at the rows
   * kept so far (`has_more` false), and reading them makes a later cancel charged; read a
   * settled run for the whole answer.
   */
  iterResults(runId: string, params: Omit<PageParams, 'cursor'> & PageOptions = {}, options?: RequestOptions): AsyncGenerator<Readonly<Record<string, unknown>>, void, undefined> {
    const { maxResults, ...query } = params;
    const first = { path: { run_id: runId }, query: pageQuery('runs.results', query) };
    return this.rows('runsResults', first, (page) => page.results, options, maxResults);
  }
}
