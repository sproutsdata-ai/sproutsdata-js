# Agent runs

Agents do research rather than retrieval. An agent run is a question worked
through for minutes, which finds candidates, checks them against criteria you
state in words, fills the enrichment columns you name, and reports its own
coverage. The flow is start, follow, read.

A run needs a key with the `dsp.agents.*` scopes: `dsp.agents.write` to start
and cancel one, `dsp.agents.read` (or write) to read and follow it. A key made
with the default scopes has neither; create one with them.

## Start

```ts
const handle = await client.runs.create(
  {
    query: 'series B fintechs in DACH with an in-house ML team',
    category: 'company', // or 'person'
    effort: 'detailed', // 'quick', 'basic', 'standard' (the default), 'detailed', 'maximum' or 'auto'
    criteria: ['has an in-house ML team'], // up to 10, in words
    enrichments: ['ml_team_evidence'], // up to 20 columns to fill
    exclusion: ['<record-id-you-already-hold>'], // up to 1,000
  },
);
console.log(handle.run_id, handle.status);
```

The earlier effort names (`minimal`, `low`, `medium`, `high`, `xhigh`, typed
`LegacyEffort`) are still accepted, and the SDK sends them as the names above.

A key may have two runs going at once, and a workspace four across its keys. Starting one
more throws `ConcurrencyLimitError` at
once, without retrying: follow one to its end or cancel it, then start again. A run frees
its place when a read sees it ended, or when it is cancelled. A run's rows are kept for a
limited time after it finishes; read after that, `results` throws `ResultsExpiredError`
(a `NotFoundError`).

`create` answers at once with the run's id; the work goes on server-side. The
run holds its tier while it goes and is billed when it settles
(`charged_usd` on the result). A run cancelled before any of its rows were
read is not billed; once rows were read while it ran (see
[The rows](#the-rows)), a cancel is charged its tier, as if the run had
completed. A failed run is not billed.

**Live public data.** `marketplace: true` lets a run also use data SproutsData does not
hold: app ratings, reviews, company registers, public contracts, share prices. The key
needs the `dsp.tools.write` scope too. Each source the run uses is charged on top of the
run, from a budget held when it starts; what is not used is released. Ask for the price
first:

```ts
const quote = await client.balance.quote({ operation: 'agent_run', effort: 'basic', marketplace: true });
console.log(quote.usd, '+ up to', quote.marketplace_budget_usd, 'covered:', quote.covered);

const live = await client.runs.create({
  query: 'Meditation apps rated above 4.5 in the App Store',
  effort: 'basic',
  marketplace: true,
});
const done = await client.runs.wait(live.run_id);
console.log(done.charged_usd); // the run itself
for (const used of done.marketplace ?? []) console.log(used.source, used.records, used.charged_usd); // on top of it
```

A row holding anything SproutsData does not itself hold lists it in `sources`: each entry
has the `column` it filled, its `kind` (`marketplace` or `web`), the site's `name`, the
page's `url` when there is one, and `as_of`, the day it was read.

**Every create starts a new run.** The API reads no `Idempotency-Key` on this
route, so `idempotencyKey` is refused here, and the SDK never repeats a create
that may have reached the API: a timeout after sending, a 500, or the API's own
504 (`upstream.timeout`). It retries only what provably started nothing (a
connection that never opened, a 503, a 429). The error it throws otherwise says
a run may have started: find it with `runs.list` before starting again.

A key without the scopes throws `PermissionDeniedError`.

## Follow it as it happens

```ts
const handle = await client.runs.create({ query: 'European neobanks with a banking licence' });

let lastEventId: string | undefined;
for await (const event of client.runs.events(handle.run_id)) {
  console.log(event.event, event.data);
  lastEventId = event.id ?? lastEventId;
}

const run = await client.runs.retrieve(handle.run_id);
console.log(run.status, lastEventId);
```

`events` yields the run's server-sent events as they happen, each with its
`id`, its `event` name, its `data` as JSON and the `raw` text. The generator
ends when the run's stream closes. The stream carries no closing frame, so read
the outcome with `retrieve` (or `wait`) afterwards. Pass an `AbortSignal` in
the options to stop early.

A stream that breaks throws `APIConnectionError`, and one silent for 60 seconds
throws `APITimeoutError`; both carry `lastEventId`. Pass it back to resume
after the last event read:

```ts
import { APIConnectionError } from 'sproutsdata';

async function follow(runId: string, lastEventId?: string): Promise<void> {
  try {
    for await (const event of client.runs.events(runId, lastEventId === undefined ? {} : { lastEventId })) {
      console.log(event.event);
    }
  } catch (err) {
    if (err instanceof APIConnectionError && err.lastEventId !== undefined) return follow(runId, err.lastEventId);
    throw err;
  }
}

await follow('<run-id>');
```

`progress` events carry what `retrieve`'s `progress` holds (below). A run
started before progress existed replays `rows.preliminary` events instead; a
person run's carry no preview.

## Read the outcome

```ts
const run = await client.runs.wait('<run-id>', { pollIntervalMs: 3_000, maxWaitMs: 900_000 });
console.log(run.status, run.stop_reason, run.charged_usd, run.effort_ran);
console.log(run.summary, run.coverage?.universe_exhausted, run.insights);
```

`retrieve` reads a run as it stands: `status` (`pending`, `running`,
`completed`, `failed` or `cancelled`), `progress`, `summary`, `effort_ran` (the
effort it ran at; for `auto`, the one chosen), `coverage` and the cost. It is
free.

`progress` says how far a run has got: its `stage` (`planning`, `validating`,
`filling`, `finishing`, then `done`), the `percent` done (it never goes down),
about how many seconds are left (`eta_seconds`) and how many `rows` `results`
serves now. `percent` and `eta_seconds` are `null` while there is no honest
estimate. The run writes a new one at most every 10 seconds, so polling more
often gains nothing.

```ts
const going = await client.runs.retrieve('<run-id>');
if (going.progress) console.log(going.progress.stage, going.progress.percent, going.progress.eta_seconds, going.progress.rows);
```

`wait` polls `retrieve` until the run settles (`completed`, `failed` or
`cancelled`) and returns it. A failed or cancelled run is returned, not thrown.
Polling starts at `pollIntervalMs` (default 3 seconds) and waits half again
longer each time, to at most 15 seconds. After `maxWaitMs` (default 110 minutes: the
longest tier runs 90 minutes, then settles;
`null` waits for as long as it takes) it throws `WaitTimeoutError`, whose `last`
is the last state seen; the run goes on server-side. Your `signal` stops the
wait at once.

Read `coverage` before trusting a count: "we found 40 accounts" and "there are
40 accounts" are different claims. `total` says how many rows the run kept,
and `coverage` says how many records match and whether those rows are all of them:

```ts
const settled = await client.runs.retrieve('<run-id>');
const c = settled.coverage;
if (c !== null) {
  console.log(c.universe, c.universe_is_exact); // records matching the resolved question, counted
  console.log(c.enumerated, c.enumeration_recall); // how many this answer carries, as a fraction
  console.log(c.universe_exhausted); // every match returned, and the count agrees
  console.log(c.constraints_unmet, c.truncated_by); // what could not be asked, and what stopped it short
}
```

## The rows

A run's rows are free to read, with its `columns` filled in on each:

```ts
const page = await client.runs.results('<run-id>', { limit: 100 });
console.log(page.columns, page.total, page.next_cursor);

for await (const row of client.runs.iterResults('<run-id>', { maxResults: 500 })) {
  console.log(row);
}
```

`results` also serves a run's rows while it goes: the rows already checked
against the question and kept, in the answer's final order, with `partial`
true. A row served stays and `total` only grows; the extra columns fill in at
the end, so read again from the start once the run has completed. While the run
goes, `has_more` false means no more rows are kept yet, and `next_cursor` is
where to read on from later: that read returns only the rows kept since.
`iterResults` stops at the rows kept so far.

```ts
const soFar = await client.runs.results('<run-id>');
if (soFar.partial && soFar.next_cursor) {
  const later = await client.runs.results('<run-id>', { cursor: soFar.next_cursor });
  console.log(later.results.length);
}
```

Reading rows while a run goes makes a later cancel charged its tier, as if the
run had completed: only a cancel before any rows were read is free.

`insights` (with `insight_sources`) on the run are not rows; keep them in their
own block.

## Listing and cancelling

`runs.list` is one page of the workspace's runs, newest first, and
`runs.iterList` walks them all. Both are free. A server that cannot list runs
yet throws `FeatureNotAvailableError` (501).

`runs.cancel(runId)` stops a run. It is free while none of the run's rows were
read; once rows were read while it ran, it is charged its tier, as if the run
had completed (`charged_usd` on the answer). A run that had already
finished stays finished, and charged.

An unknown run id throws `NotFoundError` (`agents.run_not_found`).
