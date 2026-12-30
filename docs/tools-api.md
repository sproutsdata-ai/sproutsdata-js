# The Tools API

The Tools API is a catalog of ready-made data tools: a tool looks something up or lists
records (a product, a company's page, job openings) and answers with what it found. Each
tool has an id, `<area>/<name>` (`amazon/product`, `linkedin/job-find-by-keyword`), and its
own input, described by its `input_schema`. It is served by the same API, with the same key.
Not to be confused with [Tools for models](tools.md), which hands the SproutsData search and
lookup to a language model.

`client.tools` reads the catalog and quotes; `client.tools.runs` runs a tool:

| Call | Answer | Cost |
|---|---|---|
| `tools.categories`, `tools.groups`, `tools.group` | the catalog, narrowed | free |
| `tools.list({ q })` | the tools these words describe, best first | free |
| `tools.retrieve(tool)` | one tool: its `input_schema`, `output_schema`, price | free |
| `tools.quote(tool, input)` | what a run of that input holds, at most | free |
| `tools.runs.start({ tool, input })` | the run, ended or still going | charged only if it succeeds |
| `tools.runs.wait(runId)` | the run, once it has ended | free |
| `tools.runs.retrieve(runId)` | the run as it stands | free |
| `tools.runs.list()` | the runs this key may read (`iterList` reads every page) | free |
| `tools.runs.cancel(runId)` | the run, stopped | free; a cancelled run is not charged |

Reading needs `dsp.tools.read`, which new keys have by default; starting and cancelling runs
needs `dsp.tools.write` (see [Authentication](authentication.md)).

## What a run costs

Every tool carries its `price`:

| `basis` | `usd` | Example, at $0.03 |
|---|---|---|
| `per_10_records` | for each 10 records the run returns (11 records are two blocks) | 3 records: $0.03; 50 records: $0.15 |
| `per_call` | a call, for a tool that answers with one record | $0.03 |

`max_usd` on a tool is a run of the most records it can return, which for a tool that
lists records can be large: a ceiling, not the price. Quote the input you mean to run
instead: the quote's `max_usd` is what that run holds, and the most it can be charged.
A tool with `runnable: false` cannot run, and `not_runnable_reason` says why:
`not_priced` (a start answers 503 `tools.not_priced`) or `unavailable` (retired,
paused or switched off). `price.source` is `admin` (a price set for the tool) or
`catalog` (the Tools service's own). `price.label` is the price in words, `$0.03 per 10
records`; a tool with several prices says `from $0.03 per 10 records`: `usd` is then the
lowest, and a run may be charged more, never past its quote's `max_usd`.

## Find a tool, quote it, run it

```ts
const found = await client.tools.list({ q: 'linkedin jobs by keyword', limit: 5 });
for (const tool of found.items) console.log(tool.id, tool.price.basis, tool.price.usd, tool.runnable);

const detail = await client.tools.retrieve('linkedin/job-find-by-keyword');
console.log(detail.input_schema);

const search = { keyword: 'product manager', location: 'Paris', country: 'FR', limit: 20 };
const quote = await client.tools.quote('linkedin/job-find-by-keyword', search);
console.log(`holds at most $${String(quote.max_usd)}`);

let run = await client.tools.runs.start({ tool: 'linkedin/job-find-by-keyword', input: search });
if (run.status === 'queued' || run.status === 'running') run = await client.tools.runs.wait(run.run_id);
console.log(run.status, run.units, 'records', '$' + String(run.cost.charged_usd), run.output);
```

`start` waits up to `wait_seconds` (the API's default 10, at most 20) for the run to end. A
run that takes longer answers `queued` or `running`: `wait` follows it, polling every 2 s at
first and at most every 10 s, and gives up after 2 hours 10 minutes, the longest a tool's run
can take (`maxWaitMs`; `null` waits as long as it takes), with `WaitTimeoutError`, whose `last`
is the run as last read; the run goes on server-side either way.

A run ends `succeeded`, `no_match` (nothing found), `rejected` (the input was refused),
`failed`, `cancelled`, `expired` (past its `deadline_at`) or `unresolved` (its outcome is
being reviewed). One that did not succeed is returned, not thrown: `run.error` says why (a
failed run's `reason` is one of `source_blocked`, `page_not_found`, `source_changed`,
`timed_out`, `input_not_supported`, `tool_unavailable` or `source_error`; reasons may be
added), and it is not charged. **Only a `succeeded` run is charged**, for the records it returned: the
first read that sees a run ended settles it, and `cost.charged_usd` (`"0.00"` until then) says
what it cost. The `output` is the tool's own shape, described by its `output_schema`.

## A start is never paid twice

Every start carries an `Idempotency-Key`. The SDK makes one unless you pass
`options.idempotencyKey`, and repeats a start whose answer was lost (a timeout, a dropped
connection, a gateway error) with the same key: the API answers the run that key started
(`replayed` true) for 24 hours instead of starting a second one. Pass your own key to make a
start safe to repeat across processes too:

```ts
const input = { asin: 'B0CP9YB3Q4' };
const first = await client.tools.runs.start({ tool: 'amazon/product', input }, { idempotencyKey: 'order-1234-product' });
const again = await client.tools.runs.start({ tool: 'amazon/product', input }, { idempotencyKey: 'order-1234-product' });
console.log(again.run_id === first.run_id, again.replayed);
```

The same key with another input is `ConflictError` (`tools.idempotency_conflict`); with
another tool, or from another key, `tools.idempotency_key_reused`.

## Runs, listed and cancelled

```ts
for await (const past of client.tools.runs.iterList({ tool: 'amazon/product', maxResults: 50 })) {
  console.log(past.run_id, past.status, past.cost.charged_usd);
}
const going = await client.tools.runs.list({ status: 'queued,running' }); // several, separated by commas
console.log(going.items.length);

const pending = await client.tools.runs.start({
  tool: 'linkedin/job-find-by-keyword',
  input: { keyword: 'data engineer', location: 'Berlin', country: 'DE', limit: 100 },
  wait_seconds: 0,
});
await client.tools.runs.cancel(pending.run_id);
```

A cancel's answer may still read `queued` or `running`: the run stops at its next step. Read
it (or `wait`) to see it `cancelled`.

## When a run is refused

```ts
import { ConcurrencyLimitError, FeatureNotAvailableError, InvalidRequestError } from 'sproutsdata';

try {
  await client.tools.runs.start({ tool: 'amazon/product', input: { asin: 'B0CP9YB3Q4' } });
} catch (err) {
  if (err instanceof InvalidRequestError) console.log(err.extra['errors']); // tools.input_invalid: each {arg, message}
  else if (err instanceof FeatureNotAvailableError) console.log(err.code); // tools.not_priced or tools.tool_disabled: never retried
  else if (err instanceof ConcurrencyLimitError) console.log('follow or cancel a run first'); // tools.too_many_runs: never retried
  else throw err;
}
```

| Code | Status | Meaning |
|---|---|---|
| `tools.tool_not_found`, `tools.group_not_found`, `tools.run_not_found` | 404 | No such tool, group or run for this workspace (`NotFoundError`). |
| `tools.input_invalid` | 422 | The input does not match the tool's `input_schema`; `err.extra.errors` lists each problem. Nothing ran. |
| `tools.not_priced` | 503 | The tool has no price, so it cannot run (`FeatureNotAvailableError`). Never retried. |
| `tools.tool_disabled` | 410, 503 | Retired, or paused or switched off (`FeatureNotAvailableError`). Never retried. |
| `tools.too_many_runs` | 429 | The workspace has as many runs going as it may (`ConcurrencyLimitError`). Never retried. |
| `tools.busy` | 429 | The Tools service is busy; retried after its `Retry-After`, with the start's key. |
| `tools.spend_cap_exceeded` | 429 | The workspace's daily Tools cap is reached; `Retry-After` is the next UTC midnight. |
| `tools.run_finished` | 409 | A cancel of a run that has already ended (`ConflictError`). |
| `credits.insufficient` | 402 | Not enough balance to hold the run (`InsufficientFundsError`). |
