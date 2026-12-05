/** The Tools API's bodies and queries, a tool id as a path, and the rules of waiting for a run. */

import type * as W from '../generated/wire.js';
import type { ToolRunsParams, ToolRunStartParams } from '../types/index.js';
import { checkLimit } from './build.js';
import { checkShape } from './shape.js';

/** `limit` on the run list, as the API caps it. */
export const MAX_RUNS_PAGE = 100;

/** The statuses a run does not leave. Only `succeeded` is charged. */
export const SETTLED: ReadonlySet<string> = new Set(['succeeded', 'no_match', 'rejected', 'failed', 'unresolved', 'cancelled', 'expired']);

/**
 * A tool id (`<area>/<name>`) as the two path segments the API reads it from. Checked as a run's
 * `tool` is, so an id the API would refuse is refused before sending.
 */
export function toolPath(what: string, tool: string): { readonly area: string; readonly name: string } {
  checkShape(what, { tool }, 'ToolRunRequest');
  const [area = '', name = ''] = tool.split('/');
  return { area, name };
}

/** The body of a run start, checked locally. */
export function runBody(params: ToolRunStartParams): W.ToolRunRequest {
  checkShape('tools.runs.start', params, 'ToolRunRequest');
  return params;
}

/** The body of a quote, checked locally. */
export function quoteBody(input: Readonly<Record<string, unknown>> | undefined): W.ToolQuoteRequest {
  const body: W.ToolQuoteRequest = input === undefined ? {} : { input };
  checkShape('tools.quote', body, 'ToolQuoteRequest');
  return body;
}

/** The query of a page of runs. */
export function runsQuery(params: ToolRunsParams): ToolRunsParams {
  checkLimit('tools.runs.list', 'limit', params.limit, MAX_RUNS_PAGE);
  return params;
}
