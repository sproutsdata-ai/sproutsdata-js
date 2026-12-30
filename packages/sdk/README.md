# sproutsdata

The official JavaScript and TypeScript SDK for the **SproutsData API**: search
and look up companies, people, patents, news, funding rounds, job openings and
market research; map who knows whom; count a company's people; start agent
runs; keep saved lists and export them; and read the balance, history and feedback.

No runtime dependencies. Node.js 22.12.0 or newer, or Deno, Bun or an edge
runtime, on a server: the client refuses to run in a browser. ESM and CommonJS,
with TypeScript types generated from the API's own models.

Upgrading from `sproutsdata@0.0.1`? Every renamed, removed or reshaped call is
in the [migration guide](MIGRATION.md).

## Install

```sh
npm install sproutsdata
export SPROUTSDATA_API_KEY=sk_dsp_live_<your-key>
```

Keys are created in the SproutsData dashboard. Every key is a live key: each
billed call is charged to the workspace's balance in US dollars, and a new
workspace starts with a free allowance for evaluation.

## Quick start

Search, then fetch the full record behind the first row:

```ts
import { SproutsData, entityHit, lookupRef, recordsOf } from 'sproutsdata';

const client = new SproutsData(); // reads SPROUTSDATA_API_KEY

const page = await client.search({ query: 'fintech companies in Germany', mode: 'auto', limit: 10 });
console.log(`${page.total}${page.total_is_estimate ? '+' : ''} matches, $${page.meta.charged_usd ?? '0.00'}`);
for (const hit of page.results) console.log(hit['account_name'], hit['domain'], hit.score);

const first = page.results[0];
const ref = first === undefined ? undefined : lookupRef(first);
if (ref !== undefined && (ref.by === 'domain' || ref.by === 'li_url')) {
  const answer = await client.entities.companies({ ids: [ref.value], by: ref.by });
  const hit = entityHit(answer, ref.value);
  for (const record of hit === undefined ? [] : recordsOf(hit)) console.log(record);
}
```

A row always has `id`, `category` and `score`; the rest is the record's own
fields. `lookupRef(hit)` says how to look a row up: a company by its domain,
else its LinkedIn page; a person by their LinkedIn URL; a document by its
`d1_...` id. A person row's `id` is a hash no lookup resolves.

## What it covers

| Call | What it does | Guide |
|---|---|---|
| `search`, `iterSearch` | Companies, people and seven document corpora; `fast` or `auto` | [Quickstart](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/quickstart.md), [Pagination](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/pagination.md) |
| `similar`, `iterSimilar` | Look-alike companies from one or more anchors | [Quickstart](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/quickstart.md#look-alikes) |
| `filterValues`, `documentFilterValues`, `sorts`, `coverage` | The filter vocabularies, the sort catalogue, what the index holds; free | [Filters](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/filters.md), [Sorting](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/sorting.md) |
| `entities.*` | Full records, one method per category | [Quickstart](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/quickstart.md#full-records) |
| `relationships.find`, `reach`, `institutions`, `ask` | Who knows whom, and why | [Relationships](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/relationships.md) |
| `orgChart.retrieve`, `departments`, `locations`, `people`, `taxonomy` | A company's people, counted, and the people one count holds | [Org charts](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/org-chart.md) |
| `enrichment.lookup`, `create`, `wait`, `results`, ... | Emails and phones for people, domains, phones and pages for companies | [Enrichment](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/enrichment.md) |
| `runs.*` | Agents: start an agent run, follow it, read it | [Agent runs](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/runs.md) |
| `tools.*`, `tools.runs.*` | Ready-made data tools run by id; a run is charged only if it succeeds | [The Tools API](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/tools-api.md) |
| `lists.*`, `searchExport`, `exports.*` | Saved lists, and CSV export as a file or a job; whole records are paid for once | [Saved lists](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/lists.md) |
| `balance.retrieve`, `balance.transactions` | The balance in US dollars and the ledger; free | [Balance and usage](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/usage.md) |
| `history.list`, `retrieve`, `metrics` | The workspace's calls and daily totals; free | [Balance and usage](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/usage.md) |
| `feedback.create`, `list`, `tags`, `votes.*` | Reports and votes on answers; free | [Feedback](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/feedback.md) |

## Search

```ts
const page = await client.search({
  query: 'payments companies in Germany with 500 to 5000 staff',
  category: 'company', // the default; or person, patent, news_article, funding_round, ...
  mode: 'auto', // the default: a model turns the words into filters; 'fast' does not
  limit: 10,
});
console.log(page.resolved_search?.filters);
```

- `auto` (the default) has a model turn everything the words ask into filters (the
  filters you send win) and is billed as an AI search; `fast` reads the words only
  for what they are about and sets no other filter, so put hard constraints in
  `filters`; it is billed as a basic search. `resolved_search` reports what was
  read. `deep` is no longer offered: start an agent run (`runs.create`) instead.
- A company or person search also returns, after the rows meeting every filter,
  rows meeting only part of it: such a row has `unmet` (each filter it misses, and
  how) and a `match_score` under 1; `total_exact` counts the exact rows and
  `total` counts both. `partial_matches: false` asks for exact matches only.
- `category: 'auto'` lets the question pick the category; it takes only
  `query`, `mode`, `partial_matches`, `marketplace`, `fields`, `limit` and `cursor`.
  `marketplace: true` lets it answer a question no category holds with live public
  data, charged at the source's price.
- Company and person searches take the typed `DiscoverFilters`; each document
  category takes its own filter type and refuses `DiscoverFilters`.
- The SDK checks every request against the server's models before sending it,
  and throws `ClientValidationError` for what the server would refuse.

Billing is per search session: page 1 costs the price list's base, which covers
its first rows; a later page costs only the rows it adds beyond those; a page
already paid for is free; asking for page 1 again opens a new session.
`meta.charged_usd` is what a page cost, in US dollars. A cursor expires after 24 hours and
must be sent with the same arguments.

```ts
for await (const hit of client.iterSearch({ query: 'fintech companies in Germany', maxResults: 200 })) {
  console.log(hit.id);
}
```

## Exports

`lists.export` and `searchExport` answer with the CSV at once, or with a job to
wait for:

```ts
const lists = await client.lists.list();
const first = lists.results[0];
if (first !== undefined) {
  const result = await client.lists.export(first.id);
  const csv = result.kind === 'file' ? result.csv : await client.exports.download((await client.exports.wait(result.job.job_id)).job_id);
  console.log(csv.split('\n')[0]);
}
```

## Balance

Prices and balances are US dollars, sent as exact decimal strings (`"0.00595"`):
a price can be a fraction of a cent. `usdToMilli`, `milliToUsd` and `formatUsd`
read, write and show them without floating point. Funds are added in the
dashboard ($10 at the least).

```ts
import { canAffordUsd } from 'sproutsdata';

const balance = await client.balance.retrieve();
console.log(balance.balance_usd, balance.reserved_usd, balance.available_usd, balance.debt_usd, balance.status);
if (!canAffordUsd(balance, '1.00')) console.warn('Less than $1 left');

for await (const row of client.balance.iterTransactions({ maxResults: 20 })) console.log(row.kind, row.amount_usd, row.action);
```

`client.credits`, `canAfford` and the `credits` figures still work, deprecated:
see [MIGRATION.md](MIGRATION.md#credits--usd).

## Tools for models

`sproutsdata/tools` gives a model three tools, `sprouts_search`,
`sprouts_similar` and `sprouts_entity_lookup`, with the same names, schemas and
results as the Python SDK, and the same schemas and results as the SproutsData MCP
server (which serves them as `sproutsdata_search`, `sproutsdata_similar_companies` and `sproutsdata_record_lookup`). It builds the definitions
and runs the calls for OpenAI or Anthropic, without importing either SDK:

```ts
import { SproutsData } from 'sproutsdata';
import { Toolset } from 'sproutsdata/tools';

const tools = new Toolset(new SproutsData(), { maxResults: 10 });
console.log(tools.openai(), tools.anthropic());
const result = await tools.run('sprouts_search', { query: 'payments companies in Germany' });
console.log(result);
```

Errors a model can act on come back as `{ error: {...} }`; a rejected key, a
missing scope or too little balance is thrown. See
[Tools for models](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/tools.md).

## Adapters

| Package | What it is |
| --- | --- |
| [`@sproutsdata.ai/ai-sdk`](https://github.com/sproutsdata-ai/sproutsdata-js/tree/main/packages/ai-sdk) | The SproutsData tools for the Vercel AI SDK |
| [`@sproutsdata.ai/langchain`](https://github.com/sproutsdata-ai/sproutsdata-js/tree/main/packages/langchain) | The SproutsData tools as LangChain tools, and search as a retriever |

Both are thin layers over `sproutsdata/tools`, with `sproutsdata` as a peer
dependency. A client given to an adapter is used as it is. See
[Integrations](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/integrations/README.md).

## Errors

```ts
import { APIError, InsufficientFundsError, RateLimitError } from 'sproutsdata';

try {
  await client.search({ query: 'fintech' });
} catch (err) {
  if (err instanceof InsufficientFundsError) {
    console.error(`need $${err.requiredUsd ?? '?'}, have $${err.availableUsd ?? '?'}`); // waiting does not help
  } else if (err instanceof RateLimitError) {
    console.error(`rate limited; retry after ${err.retryAfter ?? '?'} s`); // already retried within maxRetries
  } else if (err instanceof APIError) {
    console.error(err.status, err.code, err.requestId);
  } else {
    throw err;
  }
}
```

Everything the SDK throws is a `SproutsDataError`. Branch on the class or on
`err.code`, never on `title` or `detail`, and log `err.requestId`. See
[Errors and retries](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/errors.md).

## Retries

Up to `maxRetries` (default 2), with full-jitter backoff, and a `Retry-After` of
up to 60 seconds waited out in full. What is retried depends on what repeating
the call costs: a billed call (search, look-alikes, lookups, relationships, org
charts), the enrichment calls and `feedback.create` are retried under their
`Idempotency-Key`, so the server charges a repeat once and starts nothing twice.
`runs.create` reads no key and every start is a new run, so one that may have
reached the server is raised, never repeated, with a note that a run may have
started. `lists.create` and `lists.delete` that may have reached the
server without an answer are raised with `reachedServer: true`, never repeated. Redirects are never followed. The default rate limit is 60
requests a minute per endpoint.

## Configuration

| Option | Environment variable | Default |
|---|---|---|
| `apiKey` | `SPROUTSDATA_API_KEY` | none: required |
| `baseUrl` | `SPROUTSDATA_BASE_URL` | `https://api.sproutsdata.ai` |
| `timeoutMs` | | `120000` |
| `maxRetries` | | `2` |
| `defaultHeaders`, `fetch`, `onResponse` | | none |

Every method takes per-call options as its last argument:

```ts
const controller = new AbortController();
await client.search({ query: 'fintech' }, { timeoutMs: 120_000, maxRetries: 0, signal: controller.signal });
await client.search({ query: 'fintech' }, { requestId: 'job-42', onResponse: (meta) => console.log(meta.rateLimit) });
```

See [Authentication](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/authentication.md#configuration).

## API keys are server-side credentials

The API refuses any key sent with an `Origin` header (a plain 401), and the
client throws if constructed in a browser. Call from a server you control. The
SDK never sends `Origin` or `Referer` and refuses them in `defaultHeaders`, and
`JSON.stringify` or `util.inspect` of the client shows the key redacted.

## Links

- The guide: [`docs/`](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/README.md); start with the
  [quickstart](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/docs/quickstart.md)
- Upgrading from 0.0.1: [`MIGRATION.md`](MIGRATION.md)
- Runnable programs: [`examples/`](https://github.com/sproutsdata-ai/sproutsdata-js/tree/main/examples/)
- What changed in each release: [`CHANGELOG.md`](CHANGELOG.md)
- The API's own changes: [`spec/CHANGELOG.md`](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/spec/CHANGELOG.md)
- Reporting a vulnerability: [`SECURITY.md`](https://github.com/sproutsdata-ai/sproutsdata-js/blob/main/SECURITY.md)

## License

The SDK code is released under the [MIT License](LICENSE).

The licence covers this code only. Use of the SproutsData API, and of the data
it returns, is governed by the SproutsData
[Terms and Conditions](https://sproutsdata.ai/terms) and
[Privacy Policy](https://sproutsdata.ai/privacy), or by your agreement with
Sprouts Inc. if you have one.
