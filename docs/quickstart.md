# Quickstart

From an API key to a search, a look-alike search and a full record, with what
each answer tells you. The other pages go deeper into one area each; the
[index](README.md) lists them.

## Before you start

You need:

1. **Node.js 22.12.0 or newer**, or another server runtime with a WHATWG
   `fetch` (Deno, Bun, an edge runtime). The SDK has no runtime dependencies.
   It refuses to run in a browser: see
   [Authentication](authentication.md#keys-are-server-side-credentials).
2. **An API key**, created in the SproutsData dashboard. Keys look like
   `sk_dsp_live_…`. Every key is a live key: each billed call is charged to the
   workspace's balance in US dollars, and a new workspace starts with a free
   allowance for evaluation.
3. **The scopes your calls need** on that key. See
   [Authentication](authentication.md#scopes).

## How searches are billed

A search is billed per search session. Page 1 opens a session and costs the
price list's base, which covers its first rows. A later page of the same
session costs only the rows it adds beyond those (often nothing), and a page
already paid for is free. Asking for page 1 again opens a new session and is
charged again. Every billed answer says what it cost in `meta.charged_usd`, in US dollars.

Look-alikes and relationships are billed by session in the same way. Lookups
are billed once per value found, however many records it shows, org charts per
call, and agent runs when they settle. A record shown whole (a lookup, a saved list, an export) is paid
for once and then free for 90 days; see [Lists and exports](lists.md). Coverage,
sorts, filter values, the balance, history and feedback are free.

## Install

```sh
npm install sproutsdata
```

The package ships ESM and CommonJS builds, with types for both.

## Configure

```sh
export SPROUTSDATA_API_KEY=sk_dsp_live_<your-key>
```

```ts
import { SproutsData } from 'sproutsdata';

const client = new SproutsData(); // reads SPROUTSDATA_API_KEY
```

Every option, the environment variables and what the constructor refuses are
in [Authentication](authentication.md#configuration).

## Your first search

```ts
const page = await client.search({
  query: 'industrial robotics companies in Germany',
  mode: 'auto',
  limit: 10,
});

console.log(`${page.total}${page.total_is_estimate ? '+' : ''} matches; this page cost $${page.meta.charged_usd ?? '0.00'}`);

for (const hit of page.results) {
  // A row always has id, category and score; the rest is the record's own fields.
  console.log(hit.id, hit.score, hit['account_name'], hit['domain']);
}
```

`category` defaults to `company`.

## Search in depth

### Choosing a mode

| Mode | What it does |
|---|---|
| `auto` (the default) | A model turns everything the words ask into filters (the filters you send win), and the description left over is matched by meaning. Billed as an AI search, and slower. The only mode of `category: 'auto'`. |
| `fast` | The words are read only for what they are about (keywords, a description matched by meaning, people's titles or skills; a document's topic), and set no other filter: put hard constraints such as a country or a headcount in `filters`. Billed as a basic search. |

A search sent without `mode` runs in `auto`. Pass `mode: 'fast'` when your
constraints are already in `filters`: it is quicker and costs less.
`resolved_search` reports what the reading inferred. `deep` is no longer offered:
`mode: 'deep'` throws `ClientValidationError` before anything is sent. To have an agent
work a question out and check every row against it, start an [agent run](runs.md).

### Choosing a category

One request searches one category:

`company` · `person` · `patent` · `academic_report` · `news_article` ·
`market_report` · `trend` · `funding_round` · `job_opening`

`company` and `person` share the `DiscoverFilters` vocabulary. Every other
category is a document corpus with its own filter and sort types, and refuses
company and person filters. See [Filters](filters.md).

To let the question pick the category, pass `category: 'auto'`. Such a search
takes only `query`, `mode`, `partial_matches`, `marketplace`, `fields`, `limit` and
`cursor`, and runs in `auto` mode, its only mode; the SDK refuses anything else locally.

```ts
const page = await client.search({ category: 'auto', query: 'recent funding rounds in the payments space' });
console.log(page.resolved_search?.category);
```

Some questions no category holds: a product's price, its reviews, a share price, a
public register. Add `marketplace: true` and the search answers those with live public
data. It is off unless you ask, and needs a key with the `dsp.tools.write` scope:

```ts
const live = await client.search({ category: 'auto', query: "Notion's rating in the App Store", marketplace: true });
if (live.marketplace) {
  console.log(live.marketplace.status, live.marketplace.source, live.marketplace.charged_usd);
  for (const hit of live.results) console.log(hit['record']); // the source's own fields
}
```

`marketplace` is set when no category answered. Its `status` is `answered`,
`nothing_found`, `no_source`, or `running` when the source needs longer: read its rows
with `client.tools.runs.wait(live.marketplace.run_id)` rather than searching again. An
answer costs $0.001 (`meta.charged_usd`) and the source's Tools price for up to 10
records (`marketplace.charged_usd`); a source that finds nothing is free. A question a
category does answer is an ordinary search.

### Query, filters, or both

A company or person search needs `query`, `keyword_query` or `filters`; a
document search needs `query` or filters that narrow it. The SDK refuses a
search with none of them.

```ts
// Query only
await client.search({ query: 'battery recycling startups' });

// Filters only
await client.search({
  category: 'company',
  filters: {
    industry: { include: ['Software & Technology'] },
    employee_count: { gte: 500, lte: 5000 },
    geo: { places: [{ value: 'Germany', level: 'country' }] },
  },
});

// Both: filters narrow, the query ranks
await client.search({
  query: 'battery recycling',
  filters: { geo: { places: [{ value: 'Germany', level: 'country' }] } },
});
```

The filter vocabulary and how to list the values a filter accepts are in
[Filters](filters.md). Ordering by a field instead of relevance is in
[Sorting](sorting.md).

### Keyword search

`keyword_query` searches company text, sent instead of `query`: a keyword, or
`{ and: [...] }`, `{ or: [...] }` and `{ not: ... }` nested. Companies only; the
document categories take the same tree as their `topic` filter
([Filters](filters.md#document-categories)).

```ts
const page = await client.search({
  category: 'company',
  keyword_query: { and: ['payments', { or: ['stripe', 'adyen'] }, { not: 'crypto' }] },
  filters: { geo: { places: [{ value: 'United States', level: 'country' }] } },
});
console.log(page.resolved_search?.keyword_query);
```

### Checked before sending

The SDK checks each search against the server's request models before sending
it: unknown fields, values out of range, closed vocabularies and the rules
across fields. A refused search throws `ClientValidationError`, sends nothing
and costs nothing. See [Errors and retries](errors.md#validation-detail).

## Look-alikes

"Companies like these": anchor on one or more companies. A bare string is a
domain; an anchor object names how its value reads (`by`: `domain`, `li_url` or
`name`) and how much it counts (`weight`).

```ts
const page = await client.similar({
  anchors: [
    'acme.com',
    { value: 'https://www.linkedin.com/company/globex', by: 'li_url' },
    { value: 'Initech', by: 'name', weight: 0.5 },
  ],
  combine: 'or',
  limit: 25,
});
console.log(page.total, page.results.length);
```

- `combine: 'and'` (the default) finds companies like all the anchors
  together; `'or'` finds companies like any one of them.
- `filters` take the same `DiscoverFilters` as a company search: the anchors
  decide who is similar, the filters which of those come back.
- Look-alikes are companies only; the SDK refuses another category.

The answer has the same shape as a search's.

## Full records

A search row carries the record's fields as the index holds them.
`client.entities` returns full records, one method per category:

| Method | Takes |
|---|---|
| `entities.companies` | domains, LinkedIn pages or names (`by`, default `auto`); up to 50, or up to 1,000 ids with `by: 'id'` |
| `entities.people` (`entities.persons` before, which still works) | LinkedIn URLs or names (`by`, default `auto`), a name with its employer as `{ name, company }`; the same limits |
| `entities.patents`, `entities.trends`, `entities.academicReports` | ids, up to 100 |
| `entities.news`, `entities.marketReports`, `entities.fundings`, `entities.jobOpenings` | names (the server's default), up to 50, or ids with `by: 'id'`, up to 100 |

A person's name can carry their employer (a domain, a LinkedIn company page or a
name), which almost always narrows it to one person. It needs `by` `name` or
`auto`:

```ts
const people = await client.entities.people({
  ids: [{ name: 'Jane Doe', company: 'stripe.com' }, 'https://www.linkedin.com/in/ada'],
});
```

A lookup answers 50 records a page and never splits a value's records across
pages. While `has_more` is true, ask again with the same params and the page's
`next_cursor`:

```ts
const ids = ['Mercury', 'Atlas', 'Orbit'];
let found = await client.entities.companies({ ids, by: 'name' });
while (found.has_more) {
  found = await client.entities.companies({ ids, by: 'name', cursor: found.next_cursor });
}
```

Lookups are billed once per value found, however many records it shows; a value
that matches nothing costs nothing, and a record the workspace has seen whole in
the last 90 days (through a lookup, a saved list or an export) is free again.

### From a search row to its full record

`lookupRef(hit)` says how to look a search row up: a company by its domain,
else its LinkedIn page; a person by their LinkedIn URL; a document by its
`d1_...` id. It returns `undefined` for a row with none of these. A person
row's `id` is a hash that no lookup resolves, so always go through
`lookupRef`.

```ts
import { entityHit, lookupRef, recordsOf } from 'sproutsdata';

const page = await client.search({ query: 'payments companies in Germany' });
const first = page.results[0];
const ref = first === undefined ? undefined : lookupRef(first);

if (ref !== undefined && ref.category === 'company' && (ref.by === 'domain' || ref.by === 'li_url')) {
  const answer = await client.entities.companies({ ids: [ref.value], by: ref.by });
  const hit = entityHit(answer, ref.value);
  for (const record of hit === undefined ? [] : recordsOf(hit)) console.log(record);
}
```

### Reading a lookup

A lookup answers one row per value sent, found values first (not in the order
sent). Each row has `id` and `query` (the value as sent), `matched_by` (how it
was read: `id`, `domain`, `li_url` or `name`), `found`, and `matches`. A domain,
a LinkedIn URL or an id finds one record. A name can match several: its row shows
every candidate, up to 10, says how many match in all (`total`, with `has_more`
when there are more than it shows), and each record says how it matched
(`match`): `exact`, `contains` (the name holds the words) or `fuzzy` (a typo
match, only when nothing else matched: a suggestion, not an answer). One record
named exactly as asked comes back on its own. A value that matched nothing comes
back with `found: false` and no matches; it is not an error.

- `entityHit(answer, value)` finds the row for a value.
- `missingValues(answer)` lists the values that matched nothing.
- `recordsOf(hit)` reads a row's matches as typed records.

```ts
import { missingValues } from 'sproutsdata';

const answer = await client.entities.companies({
  ids: ['adyen.com', 'checkout.com', 'no-such-company.example'],
  by: 'domain',
  fields: ['account_name', 'industry', 'employee_count'],
});
console.log('not found:', missingValues(answer));
```

On company and person lookups, `fields` keeps only those fields of each record
(and its `id`, and how it matched: `query`, `matched_by` and `match`). The server returns full records and the SDK applies `fields`
locally. On document lookups `fields` is sent to the server; `*` adds bulk
fields, which can be very large.

## Reading an answer

The answer carries fields that say how far to trust it:

| Field | What it tells you |
|---|---|
| `total`, `total_is_estimate` | How many matched. When `total_is_estimate` is true, `total` is a floor: show "1,200+", not "1,200". With partial matches on, `total` counts them too. |
| `total_exact`, and each row's `unmet`, `match_score`, `matched_filters` | A company or person search also returns, after the rows meeting every filter, rows meeting only part of the search. Such a row lists what it misses in `unmet` (each filter, and how: `close`, `near`, `no_data`, `partly_met` or `missed`), and its `match_score` is under 1. `total_exact` counts the exact rows. Partial rows are charged like any other; pass `partial_matches: false` for exact matches only. |
| `has_more`, `next_cursor` | Whether another page exists, and the cursor to fetch it. See [Pagination](pagination.md). |
| `degradation` | What the server could not do for this request, each with a `reason`, a `detail` and an `impact` (`recall`, `precision`, `freshness`, `fields`). Empty means checked and nothing degraded. |
| `resolved_search` | What the server decided the request meant: the filters an `auto` reading inferred (`filters_source`), the sort applied, any conflicts. |
| `suggestion` | Advisory, or `null`: a different `category` would probably have answered better (`kind: 'search'`; the rows still come from the search you asked for), no single search answers it, so an [agent run](runs.md) fits (`kind: 'agent'`), or, on an empty first page, filters to leave out (`kind: 'relax'`, with `without`). |
| `attribution` | Which corpora the content came from, and how fresh each is. |
| `meta` | `request_id` (quote it to support), `as_of`, `credential`, `charged_usd` (and the deprecated `credits_charged`), `balance_usd`. |

Show degraded recall to your own users rather than hiding it:

```ts
const page = await client.search({ query: 'battery recycling startups' });
const recall = page.degradation.filter((d) => d.impact === 'recall');
if (recall.length > 0) console.warn('Results may be incomplete:', recall.map((d) => d.detail));
```

### When nothing matches

Every empty first page carries a `no_match` degradation whose `detail` says why.
When leaving out one filter would find records, `page.suggestion` says so: its
`kind` is `'relax'`, its `category` is `null`, and `without` lists those
filters, fewest records first, each with the `total` the search finds without
it. `filter` names the request field (`topic` means the query's topic) and
`label` says it in words. A search that finds nothing is free.

```ts
const filters = { geo: { places: [{ level: 'country' as const, value: 'Iceland' }] }, employee_count: { gte: 5000 } };
const empty = await client.search({ query: 'enterprise software', filters });
if (empty.suggestion?.kind === 'relax') {
  for (const option of empty.suggestion.without ?? []) console.log(`${String(option.total)} without ${option.label ?? option.filter}`);
}
```

`examples/relax-search.ts` runs the search again without the first filter
listed. More reasons qualify an answer:

- `sparse_filter`: an applied filter's field is held by few records (under
  5%), so a small `total` may reflect missing data rather than a narrow ask.
  The numbers are in `resolved_search.sparse_filters` (`filter`, `record_type`,
  `populated`, `of`, `share`).
- `still_running`: a live source is still answering a `marketplace` search. Its rows
  are at `client.tools.runs.wait(page.marketplace.run_id)`; searching again would run,
  and charge for, another.
- `topic_not_required`: none of the records the filters match mention the
  query's topic, so they are ranked by how close they come to it.

### What the index holds

`client.coverage()` reports what the index holds, by segment. It is free.

```ts
import { totalFor } from 'sproutsdata';

const report = await client.coverage({ category: 'company' });
for (const segment of report.segments) console.log(segment.name, segment.total, segment.with_embeddings);
console.log('companies:', totalFor(report, 'company'));
console.log('not in the index:', report.not_in_index);
```

`totalFor(report, category)` sums a category's segments without counting
people twice (people's ties to institutions are a segment of their own). A
segment's `with_embeddings` is how many records a semantic query can reach;
`null` means no vector retrieval runs against it.

## Next

- [Pagination](pagination.md): every page of a search, safely.
- [Errors and retries](errors.md): what is thrown, what is retried, and why.
- [Tools for models](tools.md): the same search as tools for OpenAI, Anthropic
  and agent frameworks.
- Runnable programs: [`examples/`](../examples/).
