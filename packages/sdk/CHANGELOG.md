# Changelog

## 0.4.0 — 2026-12-30

### Added

- Live public data, off unless you ask. `search({ category: 'auto', query, marketplace: true })`
  answers a question none of SproutsData's own data does (a product's price, reviews, a share
  price): the answer's `marketplace` names the source and what it was charged.
  `runs.create({ query, marketplace: true })` lets an agent run use such sources, and lists them
  on the run's `marketplace`. `balance.quote({ operation: 'agent_run', effort, marketplace: true })`
  adds the budget they may spend (`marketplace_budget_usd`). Both calls need the
  `dsp.tools.write` scope.
- `DiscoverFilters.current_role_started`: when a person began the job they hold now.
- A search `suggestion` of kind `agent`; a failed Tools run's `reason`; a tool price's `label`
  ("from $0.03 per 10 records" when a tool has several prices). `tools.runs.list({ status })`
  takes several statuses separated by commas.
- The error codes `credits.free_paused` (`RateLimitError`, never retried) and
  `tools.usage_retired` (`FeatureNotAvailableError`).

### Changed

- A search sent with `marketplace: true` that may have run is thrown, not repeated: its live
  source is charged by its own run, so a repeat could be charged again. Every other search is
  retried with its `Idempotency-Key`, as before.

## 0.3.2 — 2026-12-29

### Fixed

- `canAffordUsd` and `canAfford` answer for enrichment. Since 28 Dec 2026 enrichment spends
  the free marketplace balance, then the paid balance, and never the free platform one: pass
  `'enrichment'` as the spender (`canAffordUsd(balance, quote.usd, 'enrichment')`). Without
  it the helpers still count the free platform balance, which enrichment can no longer spend.
  `'platform'` (the default) and `'tools'` are unchanged.

## 0.3.1 — 2026-12-24

### Changed

- The package metadata's contact address is `support@sproutsdata.ai`, off the old domain. The
  code is unchanged.

## 0.3.0 — 2026-12-17

### Added

- `client.entities.people(...)`, which looks people up at `/v1/entities/people`, the route's
  new name. Same params and answer as `persons`.
- The AI-framework lookup tool calls `entities.people` for people.

### Changed

- The API key is read from `SPROUTSDATA_API_KEY`, and the base URL from
  `SPROUTSDATA_BASE_URL`, the product's name. The README, the guides and the examples say so.
- `client.entities.persons(...)` is `people` under its old name. It keeps calling
  `/v1/entities/persons`, which the API still serves, and keeps working unchanged.

### Deprecated

- `SPROUTS_API_KEY` and `SPROUTS_BASE_URL`: still read when the new names are unset, with a
  deprecation warning, until 1.0. Rename them `SPROUTSDATA_API_KEY` and `SPROUTSDATA_BASE_URL`.

### Fixed

- `SparseFilter` and the tools' `SparseFilterNote` (each `resolved_search.sparse_filters` row)
  are typed as the API sends them, `{filter, label, record_type, no_data}`. They were typed
  with `populated`, `of` and `share`, which the API no longer sends (always `undefined`), and
  without `label` and `no_data`. Code that reads those three fields no longer compiles.

## 0.2.0 — 2026-12-15

Everything is priced in US dollars (one credit was one cent, so no amount changes). Nothing
breaks: every credit name still works, deprecated. [MIGRATION.md](MIGRATION.md#credits--usd)
maps each old name to its new one.

### Added

- Every model carries its amounts in US dollars as exact decimal strings beside the credit
  figures: `balance_usd`, `available_usd`, `reserved_usd`, `debt_usd` on the balance and each
  wallet; `meta.charged_usd` and `meta.balance_usd`; `charged_usd` on runs, history rows,
  lists, enrichment and Tools runs; a quote's `usd`; a ledger row's `amount_usd` and
  `balance_after_usd`; a Tools price's `usd` and `max_usd`; `history.metrics()` `total_usd`.
- `client.balance` (the `Balance` resource), `InsufficientFundsError` with `availableUsd` and
  `requiredUsd`, and `canAffordUsd(balance, usd, spender?)`, which compares exactly.
- `usdToMilli`, `milliToUsd` and `formatUsd`: read, write and show dollar strings as `bigint`
  thousandths of a cent, without floating point.
- `ExportFile.chargedUsd`, read from `X-Charged-USD` (or from `X-Credits-Charged`, a credit a
  cent, when only that is sent).
- The `BalanceOut` type.

### Deprecated

- `client.credits` and `Credits` (use `client.balance`, `Balance`), `InsufficientCreditsError`
  (the same class as `InsufficientFundsError`), `availableCredits` and `requiredCredits`,
  `canAfford`, and `ExportFile.creditsCharged`. They will be removed in a later release.

### Changed

- Docs, examples and messages speak of dollars and a balance, and say funds are added in the
  dashboard, $10 at the least. The spec is synced from sproutsdata-py.

## 0.1.1 — 2026-12-09

Wording only: no call, type or behaviour changed.

- Every message, doc comment and page writes the company's name as SproutsData
  (Sprouts Inc. for the legal entity): the key and connection errors, the README,
  the guides and the package metadata (`description`, and a new `author`,
  `SproutsData`).
- The tools docs say what the SproutsData MCP server shares with
  `sproutsdata/tools`: the input schemas and result shape. It serves the tools as
  `sproutsdata_search`, `sproutsdata_similar_companies` and
  `sproutsdata_record_lookup`; the SDK keeps the `sprouts_` names.
- The spec is re-vendored from sproutsdata-py (spec 2026-12-08 and 2026-12-09): the
  `connection_unsent` tool message says "the SproutsData API", and
  `npm run check:public-text` refuses a misspelling of the company's name.

## 0.1.0 — 2026-12-05

The SDK realigned to the new SproutsData API. **Breaking** for
code written against the published `0.0.1`: [MIGRATION.md](MIGRATION.md) shows
every changed call with its replacement.

### Removed

- `dangerouslyAllowBrowser`: the client refuses to run in a browser, and the
  server refuses any key sent with an `Origin` header.
- The `integration` option and the `X-SproutsData-Client` and `X-Dsp-Source`
  headers, which the backend no longer reads.
- `credits.usage()` and `members.resolve()`, which the API does not serve.
- Test keys, which the backend retired: keys look like `sk_dsp_live_…`, and a
  `sk_dsp_test_…` key throws `ClientValidationError` saying so. Tool results no
  longer carry `environment`, and `meta.environment` is a deprecated constant
  (`'live'`).
- `mode: 'deep'`, which the backend no longer offers: it throws
  `ClientValidationError` pointing to `runs.create()`, the agent run that does that
  work now. `SearchEnvelope.coverage` is gone with it (an agent run still carries
  `coverage`), and so are the search tool's `coverage_truncated` and
  `constraint_unmet` caveats.

### Changed

- **A call waits 120 seconds for its answer by default** (`timeoutMs` 120,000; was 60,000):
  well past the API's own 25-second budget per request and a Tools run start's 20-second wait.
  `timeoutMs` still sets it per client or per call.
- **`wait` waits as long as the work can take**: `runs.wait` 6,600,000 ms by default (was
  900,000: the longest tier runs 90 minutes, then settles), `enrichment.wait` 23,400,000 (was
  1,800,000: the API stops a job at 6 hours) and `tools.runs.wait` 7,800,000 (a Tools run may
  take 2 hours). `exports.wait` stays 900,000. `maxWaitMs` still takes a shorter limit, or
  `null` for none.
- **The search tool defaults to `auto`** (was `fast`): a model that writes a place, size
  or industry in `query` now gets them applied as filters. Its `mode` text says so, and
  that `fast` applies only the filters sent. A document search's description says the
  company and person `filters` do not apply to it, instead of "refused".
- **`parser_not_run` fires in `fast`**: the caveat now counts the keywords a `fast` search
  takes from the words as not applying them, so a model that picks `fast` and leaves a
  place, size or industry in `query` is told it was not applied. It never fired before.
- **Look-alike anchors**: the API now reports what each company name sent as an anchor
  became, and the tool result's `interpreted_as` carries those
  `anchor_matches` when there are some. The `anchors_unreported` caveat names only the
  anchors sent by domain or LinkedIn URL, whose resolution the API still does not report.
- **One shape across the API**: a saved list names a record `{ category, id }`, as search
  and lookups do (was `entity_category` / `entity_id`): `lists.create({ category })`, the
  items of `addItems`, `removeItems` and `searchExport`, and a list's and an item's fields.
  `lists.list()` and `lists.items()` answer the standard envelope (`results`, `total`,
  `has_more`, `next_cursor`, `meta`); a page of items says what it cost in
  `meta.credits_charged`. `by` takes one vocabulary (`auto`, `id`, `domain`, `li_url`,
  `name`), `auto` by default everywhere: record ids are `by: 'id'` (`by: null` still sends
  `id`), named documents without `by` read `d1_...` ids as ids and the rest as names, a
  look-alike anchor without `by` is read by its shape, and an institution's `id` goes back
  with `by: 'id'` (was `inst_key`).
- **Errors**: an unknown path is `route.not_found` (`NotFoundError`) and a wrong method
  `method.not_allowed` (`InvalidRequestError`); both were `request.invalid`.
- **Environment variables**: the key is read from `SPROUTS_API_KEY` and the base
  URL from `SPROUTS_BASE_URL`, as the docs name them. `SPROUTSDATA_API_KEY` and
  `SPROUTSDATA_BASE_URL` are still read, with a deprecation warning, until 1.0;
  `DSP_API_KEY` and `DSP_BASE_URL` are no longer read.
- **Search** covers every category (or `auto`, which lets the question choose)
  and the `auto` and `fast` modes (see below for what each reads); document
  categories take their own
  filters and refuse company ones. Billing is per search session, and
  `meta.credits_charged` is what each page cost. `iterSearch()` walks the pages.
- **Lookups** default to `by: 'auto'`; company and person lookups apply `fields`
  locally. `lookupRef(hit)` says how to look a search row up.
- **Credits**: `credits.retrieve()` (`balance`, `reserved`, `available`, `debt`,
  `status`) and `credits.transactions()`; a frozen wallet throws
  `WalletFrozenError`.
- **Lists** have unique names (`ListNameTakenError`) and take up to 1,000 items
  per request; `lists.export()` and `searchExport()` return
  `{ kind: 'file', csv }` or `{ kind: 'job', job }`, followed with
  `exports.wait()` and `exports.download()`.
- **Org chart** (`orgChart.retrieve`, `departments`, `locations`, `taxonomy`),
  **relationships** (`find`, `reach`, `institutions`, `ask`), **runs**,
  **history** and **feedback** (reports, tags and votes) follow the new routes.
- **Errors** follow the backend's codes; every key failure is one
  `AuthenticationError`.
- **Tools** (`sproutsdata/tools`) are rebuilt on the client with the shared tool
  specs; `resolveClient`, `ConnectionOptions` and `isApplicationError` are
  exported for adapters, and a client from a second copy of the package is
  recognised.
- **Agent run effort** is named `quick`, `basic`, `standard` (the default),
  `detailed` and `maximum` (plus `auto`), as the API names it. The earlier names
  (typed `LegacyEffort`) are still accepted by `runs.create()` and `credits.quote()`
  and sent as the new ones.
- **`RelationshipInstitution`** is now the answer type; a request's institutions are
  `RelationshipInstitutionInput` (**breaking** for code that typed them).
- **Errors**: every code the backend sends an API key is mapped. Two answers are never
  retried whatever their status: a third agent run on a key that has two going
  (`ConcurrencyLimitError`, which used to sleep its 30-second Retry-After twice before
  failing) and a refused credit hold (`CreditsRefusedError`).
- **Document filters** are checked as the server checks them: a `topic` tree has
  `keyword_query`'s limits on every document category, `investors` on a funding round
  (a `MatchAllEntityFilter`) needs an entry, and filters of empty lists or objects
  alone narrow nothing, so a document search then needs a `query`.
- **`credits.quote()`** takes `operation: 'enrichment'` with `fields` (each field at its
  own price, for up to 10,000 records); `fields` for another operation, an unknown or
  repeated field, and a `lookup` quote over 1,000 records are refused locally.
- **Billed calls carry an idempotency key**: search, look-alikes, entity lookups,
  relationships and org charts send a generated `Idempotency-Key` (or yours, in
  `options.idempotencyKey`), so one that timed out, lost its connection after sending, or
  met a gateway's 408, 502 or 504 is retried with the same key and charged once. It used to
  be thrown with `reachedServer: true`. A page walk sends your key and request id with its
  first page only: each later page is its own call, with its own key. Your key must be 1 to
  120 letters, digits or `._:-`, as the API takes it (0.0.1 took 1 to 255 printable
  characters); anything else throws `ClientValidationError` before sending.
- **A gateway's answer is not the API's**: a 408, 502 or 504 without the API's code
  throws `GatewayError` (it used to be `ServiceUnavailableError` or `UpstreamTimeoutError`,
  whose "nothing was charged" only the API can promise). It is repeated where a repeat is
  free or carries its key; any other call throws with a note saying what may already have
  happened. The API's own 504 (`upstream.timeout`) is still `UpstreamTimeoutError`; like a
  500, it is not repeated for a list create or delete, nor for a call that charges before it
  unlocks (see "Whole records are paid for once" below).
- **Tool errors** say `retryable` by the error's `concept`, so a refused credit hold and a
  concurrency limit are no longer offered to a model as retryable. Every tool is charged and
  calling one again sends a new request with a new key, so nothing whose work may have run is
  retryable either: a timeout or dropped connection after sending, a gateway's answer, a 500
  or the API's own timeout. Their message says a repeat can be charged again. A redirect (the base URL
  is not the API's) is thrown to the application however the fetch reports it, and invalid
  `Toolset` settings throw `ClientValidationError`.
- **Unknown client options are refused**: the constructor throws `ClientValidationError`
  naming any option it does not take, instead of ignoring it. A misspelling such as
  `baseURL` (the spelling other SDKs use) used to leave the client calling the production
  API; the error now suggests `baseUrl`.
- **Look-alike tool**: a result row is recognised as one of the anchors by its own
  `domain` only (a company row's `id` is a sealed reference, not its domain), and
  `anchors_removed` names it by that domain.
- **Field errors** keep every entry the server gave a message; one without a `loc` reads
  as the whole request (`loc: []`).

### Changed because the API changed

- **Synced to the shared spec at sproutsdata-py `1b3cab1`** (the API at its 2026-12-05
  release):
  - `credits.retrieve()` returns `wallets`: `global` (bought credits), `free_platform`
    and `free_marketplace`, each with `balance`, `reserved` and `available`; the
    top-level figures are their totals. `canAfford(credits, n)` now compares `n` with
    what the platform's calls may spend (free platform and global credits), and
    `canAfford(credits, n, 'tools')` with what a Tools run may (free marketplace and
    global): free marketplace credits never pay for a search, nor free platform ones
    for a Tools run.
  - `credits.free_daily_cap` (429): a workspace that has never bought credits has
    spent its daily free allowance for an action. A `RateLimitError`, thrown at once
    and never retried (its `Retry-After` is the next UTC midnight); `extra` carries
    `action`, `daily_cap_credits`, `used_credits` and `resets_at`.
  - Usage-history rows carry `error_reason`, one short sentence on why a call failed.
  - Every Tools catalog entry and quote carries `runnable` and `not_runnable_reason`
    (`not_priced`, `unavailable` or `null`), and `price.source` (`admin` or `catalog`).
  - `lists.iterItems` counts the rows under `results`, where the API pages them: a
    walk with `maxResults` stopped counting before, so it fetched, and on this billed
    route paid for, rows it never yielded.
  - A Tools run start's `Idempotency-Key` is optional, as the API treats it (the SDK
    still always sends one).
  - Tools: the lookup tool takes `by` `id` or `auto` for patents, trends and academic
    reports (sent as no `by`) and `auto` for the named document categories (the
    default stays `id`); a document search under the application's baseline filters
    is refused before sending (`documents_conflict_with_application`); `sort` takes at
    least one clause and an anchor's `value` at most 512 characters.
  - Tools: `credits.free_daily_cap` is answered in the tool's own words (the free
    daily allowance is used up and resets at 00:00 UTC, the next day), with
    `retryable: false` and no `retry_after`, so a model is never told to wait or call
    again. A `job_opening` search may name only `include_domains` or
    `exclude_domains`, with no `query` or `filters`, as the API takes it.

The API changed these after the rest of this release was written; the SDK follows it.

- **A key that is not valid answers `auth.invalid_key`** (401, `AuthenticationError`):
  a mistyped, revoked, rotated or expired key, where it was `auth.unauthorized`, which
  now means no key at all. A revoked or rotated key stops working within seconds, no
  longer up to five minutes.
- **An org chart for a company no record holds answers `company.not_found`** (404,
  `NotFoundError`, nothing charged), where it was a 422.
- **`idempotency.conflict`** (409, `ConflictError`, never retried): an
  `idempotencyKey` used the same day for a different request.
- **A location filter's places take `group`**: places sharing one are a place stated in
  full ("Chicago" in "Illinois"), and groups are alternatives.
- **Ledger rows name their call**: `request_id`, `key_id` and `run_id` on each
  `credits.transactions` row.
- **Agent runs are capped per workspace too**: four at once across its keys, beside two
  per key; `quota.concurrency_exceeded` says which in `extra.scope`.
- **An agent run start is never repeated, and takes no key**: the API now starts a new run
  on every `POST /v1/agents/runs` and reads no `Idempotency-Key` there, so a repeated start
  would be a second run holding a second tier. `runs.create` is a `billed` operation:
  `idempotencyKey` is refused on it, it is retried after a 503, a 429 or a connection that
  never opened, and thrown after a timeout once sent, a 500 or the API's own 504, with a
  message that a run may have started and to find it with `runs.list`.
- **Runs report progress and serve rows while they go**: `RunResult.progress`
  (`RunProgress`: `stage`, `percent`, `eta_seconds`, `rows`) and `progress` events replace
  `rows.preliminary`, which only runs started before the change replay. `results` serves the
  rows checked so far while a run goes, with `RunResultsEnvelope.partial` true; `iterResults`
  stops at the rows kept so far (`has_more` false) instead of following the cursor a running
  run always hands back.
- **A cancel after rows were read while the run went is charged its tier**, as if the run
  had completed. A cancel before that, and a failed run, are still free.
- **`lock_filters`** in `auto` on a company or people search writes the words as a
  description first and is billed as an AI search; in `fast` they are searched as typed and
  billed as `fast` (field descriptions only).

- **A search without `mode` runs in `auto`**, the API's new default: a model turns
  everything the words ask into filters, billed as an AI search (`search_auto` in
  `credits.quote()`). `fast` now reads the words only for what they are about
  (keywords, a description matched by meaning, people's titles or skills; a
  document's topic) and sets no other filter, so hard constraints belong in
  `filters`. The SDK sends no mode unless you pass one, so it follows the API, and
  the search tool now defaults to `auto` too; the LangChain retriever still sends
  `fast` with a category unless told otherwise.
  **Price:** with the API's built-in prices, `auto` costs 0.595 credits for a page of up
  to 10 rows against 0.5 in `fast` (19% more), and 0.085 a row beyond that against 0.08
  (6% more): a full page of 25 rows is 1.87 credits against 1.7. Pass `mode: 'fast'` to
  keep the old price; `credits.quote({ operation: 'search_auto' })` says what a deployment
  charges.
- **Partial matches.** A company or person search returns, after the rows meeting
  every filter, the rows meeting part of it: each row has `matched_filters`,
  `match_score` and, on a partial row, `unmet` (`UnmetFilter`); a page has
  `total_exact`, and `total` counts both. `search()` and `iterSearch()` take
  `partial_matches` (`false` for exact matches only; refused locally for document
  categories, as the API refuses it). Partial rows are charged like any other row, so a
  search that returns them costs more: send `partial_matches: false` to pay only for
  exact matches. The search tool keeps the three fields on a partial row (one with
  `unmet`, or a `match_score` below 1) whatever the projection, returns `total_exact`,
  adds a `partial_rows` caveat (without the exact count when the API gave none), and
  takes `partial_matches`.
- **Whole records are paid for once.** A workspace that has bought credits sees each
  record whole in a lookup, a saved list or an export, and pays the lookup price the
  first time, unlocked for 90 days by any of those routes; others see the search-row
  fields, free. `AddItemsResponse` and `ListItemsResponse` carry `credits_charged`,
  and an export file is an `ExportFile` with `creditsCharged`, `fieldTier`, `rows`
  and `skipped`, read from the answer's headers (`ExportJob` names the other
  variant). Adding list items, reading them and both exports read no
  `Idempotency-Key` and charge before they unlock the records, so they are not
  repeated when their work may have run: a gateway's answer throws `GatewayError`, a
  500 `InternalServerError` and the API's own timeout `UpstreamTimeoutError`, each
  saying the call may have been charged (a repeat could charge the same records
  again). A 503 or a 429, answered before any work begins, is still retried.
- **Lists have their own scopes**: `dsp.lists.read` to read, `dsp.lists.write` to
  change. Keys made without choosing scopes get both.
- `re_enrich` says which repeats are free: a value already found for the same
  LinkedIn profile or SproutsData record. A row sent with only a name and a company is
  looked up, and charged, each time.

### Fixed

- **Local checks no longer refuse what the API accepts.** A person lookup refuses
  `by` `li_url` or `id` only when a `{ name, company }` value names an employer, as
  the API does (`{ name }` alone, or an empty `company`, is sent). Lengths are
  counted in characters, as the API counts them, so an emoji counts once in a
  `query`, a keyword or any other bounded text. A domain is blank only as the API
  reads it (U+FEFF is not whitespace there; U+001C to U+001F are).
- **A `funding_rounds` round that names nothing is refused locally**, with the
  API's words: each round needs a stage, a date, `down_round` or investors.
- **Walks past 10,000 rows where the API allows it.** The 10,000-row paging limit is
  the search cursor's, so it now applies only to the operations that use it (search,
  similar, the entity lookups, agent runs, relationships, the org chart). A list's
  items (a list holds up to 50,000), the credit ledger, the usage history, feedback,
  enrichment jobs and Tools runs page on until their last row instead of throwing
  `PaginationDepthExceededError`.
- **The Idempotency-Key each route takes.** Enrichment jobs and lookups and
  `feedback.create` store the key as given, so they take any printable key of 1 to
  255 characters (a UUID in braces, a key with spaces); the billed reads and Tools
  runs keep the 1 to 120 letters, digits or `._:-` their billing needs.
- `history.list` takes an empty `action_type`, which the API reads as no filter.
- Docs: a lookup that continued as an enrichment job is listed by
  `enrichment.list`; a usage-history row of a Tools run has its `run_...` id; the
  document lookups' default `by` is `auto` (ids when every value is a `d1_...` id).

### Added

- **`exports.download(jobId, { asFile: true })`**: a finished export's file as an `ExportFile`, with
  what the export headers say about it (`rows`, `skipped`, `fieldTier`,
  `creditsCharged`), as `searchExport` and `lists.export` answer at once. A header that is
  missing or unreadable is `undefined`, never an error. Without `asFile`, `download` still
  returns the CSV text alone.
- **The Tools API (`client.tools`).** A catalog of ready-made data tools, each run by its id
  (`<area>/<name>`) with its own input: `categories`, `groups`, `group`, `list`, `retrieve`
  (its `input_schema`, `output_schema` and price) and `quote`, all free; and
  `client.tools.runs`: `start`, `wait`, `retrieve`, `list` / `iterList` and `cancel`. A run is
  charged only if it succeeds, per 10 records it returns or per call. A start is keyed: one
  whose answer was lost is repeated with its key and answers the same run (`replayed`), never
  a second paid one. `tools.not_priced`, `tools.tool_disabled`, `tools.too_many_runs`,
  `tools.spend_cap_exceeded` and `tools.units_mismatch` are never retried. Request shapes
  now check a string's `pattern`, so a malformed tool id is refused before sending.
- **A name lookup shows every candidate.** A company or person looked up by name answers
  every record it matches, up to 10, each tagged with the value that found it (`query`,
  `matched_by`) and how it matched (`match`: `exact`, `contains`, or `fuzzy`, a typo
  match offered only when nothing else matched). Each row says how many match in all
  (`total`, `has_more`). `entities.persons()` takes a name with its employer,
  `{ name, company }`, with `by` `name` or `auto` (anything else throws
  `ClientValidationError` before sending). Every lookup takes `cursor`: 50 records a
  page, a value never split, the next page being the same call with
  `cursor: page.next_cursor`. A projection by `fields` keeps `query`, `matched_by` and
  `match`. Lookups are billed once per value found.
- **The lookup tool shows every candidate too.** `sprouts_entity_lookup` answers each
  value as its `query`, with `matched_by`, `total`, `has_more` and up to 10 `matches`,
  each keeping its `match`; the answer carries `total`, `has_more` and `next_cursor`,
  and the tool takes `cursor`. A person's employers go in `employers`, one per id
  (refused unless the lookup is a person's by `name` or `auto`, with one per id).
  New caveats: `fuzzy_matches` (confirm a typo match before using it) and
  `more_candidates` (narrow a crowded name: a person's employer, a company's domain).
  `ambiguous` is gone: several `matches` say it.
- **`lookupRef()` reads the API's own `lookup_ref`** when a row carries it, so a row whose
  `fields` left out its domain is still lookable (`SearchHit.lookup_ref`, typed
  `SearchHitLookupRef`: `route`, `by`, `id`).
- **Two new refusals**: `auth.browser_key` (403, `PermissionDeniedError`) for a key sent
  from a browser, and `similar.anchor_not_found` (422, `InvalidRequestError`) when no
  look-alike anchor is in the index.
- `onResponse` on the client and per call; `scripts/smoke-live.mjs` checks a
  deployment with the check names the Python SDK shares.
- Requires Node.js 22.12.0 or later.
- An empty search says why: `degradation` carries `no_match`, and
  `suggestion` can be `kind: 'relax'` with `without`, the filters whose removal
  alone finds records (`examples/relax-search.ts`). `sparse_filter` and
  `topic_not_required` name thin filters and unmentioned topics. The search
  tool's `interpreted_as` carries `sparse_filters`.
- `credits.quote()`: what a call would cost, from the live price list (free; it
  holds nothing). `meta.credits_balance` is the balance after each billed call.
- `APIError.nextStep`: the server's one sentence on what to do now, after
  `detail` in the message; tool errors carry it after the detail too.
- `client.enrichment`: emails and phones for people (`contacts`), domains, phones and
  LinkedIn pages for companies (`accounts`). `lookup()` answers up to 20 items in the call
  (one that does not finish becomes a job); `create()` starts a job, followed with
  `retrieve()`, `wait()` (on the spec's `enrichmentWait` rhythm), `results()` /
  `iterResults()`, `list()` / `iterList()` and `cancel()`. Requests the server would refuse
  are refused locally in its words; both keyed calls send an `Idempotency-Key`. Each field
  has its price (by default 1 credit, a phone number 9); a request holds at most 30,000
  credits; only values newly found are charged, and `values_found` counts them (on a lookup,
  a row, and a job once it has ended); a field with no value says why (`reason`). Needs the `dsp.enrichment.*` scopes
  (`examples/enrichment.ts`, `docs/enrichment.md`).
- `orgChart.people()` and `iterPeople()`: the people one cell of a company's chart
  counts, a page at a time, named by the chart's `company_ref` (every chart answer
  carries one, and a company search row's `id` is one). Billed per page that lists
  anyone.
- `ResultsExpiredError` (410, a `NotFoundError`: a run's or an enrichment job's rows are no
  longer kept), `ConcurrencyLimitError` (a `RateLimitError`), `CreditsRefusedError` (a
  `ServiceUnavailableError`) and `GatewayError`.
- `APIError.concept`: the kind of failure in the names both SDKs share (`rate_limit`,
  `gateway`, ...), as the Python SDK's `APIStatusError.concept` gives it.
- `SproutsDataError.idempotencyKey`: the key a keyed call sent, on whatever it throws. When
  its retries run out on work that may have run, the message says so; send the same key to
  repeat the call, charged once and starting nothing twice (a new key is a new request).
- Refused locally, as the API refuses them: a `query` of only whitespace (an older API
  charged it and answered with the whole index), `category: null`, a per-call
  `timeoutMs` or `maxRetries` the client itself would refuse, and a `wait` whose
  `pollIntervalMs` is not a positive number or whose `maxWaitMs` is negative or not
  finite (a zero interval polled without pause, a negative one for ever). `category: 'auto'` takes
  `fields`.
- The types of the current API: the new document and trend filters,
  `lock_filters` and `fields` on the search bodies, `resolved_search.read_as` and
  `anchor_matches`, and the enrichment, org chart people and credit purchase types.
  Generic backend names carry their feature (`EnrichmentJob`, `OrgChartPlacement`,
  `CreditPurchase`, ...).

## 0.0.1 — 2026-10-14

The first public release of `sproutsdata`, the official JavaScript / TypeScript
SDK for the SproutsData API. Until 1.0, a minor version may include breaking
changes; each one will be listed here.

### Included

- **Search**: `search()` in `fast`, `auto` and `deep` modes over companies,
  people and the document categories (patents, news, funding rounds, job
  openings, market and academic reports, trends), with typed filters, sorting,
  `keyword_query`, and `searchPages()` for cursor pagination up to the API's
  10,000-result depth cap.
- **Look-alikes**: `similar()` for companies like a set of anchors.
- **Catalogues**: `filterValues()`, `iterFilterValues()`,
  `documentFilterValues()`, `sorts()` and `coverage()`.
- **Entities**: `client.entities` looks up full records by id, domain, name or
  LinkedIn URL, and reports every id it could not find.
- **Relationships**: `client.relationships` finds people connected to a set of
  companies, who a person can reach at a target company, the institutions they
  share, and answers the same questions asked in words (`ask()`).
- **Org charts**: `client.orgChart` for a company's grid, departments and
  locations.
- **Agent runs**: `client.runs` creates, follows (server-sent events), waits
  for, cancels and lists agent runs, and pages through their results.
- **Account**: `client.credits` (balance and key usage), `client.history`
  (past calls, their detail and metrics) and `client.members`.
- **Feedback**: `client.feedback` files reports and help requests, lists them,
  and casts votes on results.
- **Saved lists**: `client.lists` creates, renames and deletes lists, adds,
  reads and removes items, and exports a list or a search as CSV where the
  deployment offers it.
- **Tools for models**: `sproutsdata/tools` exposes `sprouts_search`,
  `sprouts_similar` and `sprouts_entity_lookup`, with the same names, schemas
  and results as the SproutsData MCP server, for OpenAI, Anthropic and any model
  that calls functions.
- **Errors and retries**: a typed error class per API error code, with
  `request_id` on every response and error. Retries follow each route's cost,
  so a billed call that may have reached the server is never repeated, and a
  `402` is never retried.
- **Runtime**: no runtime dependencies, Node.js 18 or later, ESM and CommonJS
  builds with full TypeScript types.

The older `DSP_API_KEY` and `DSP_BASE_URL` environment variables are still read
when `SPROUTSDATA_API_KEY` and `SPROUTSDATA_BASE_URL` are unset, with a
deprecation warning, until 1.0.
