# API contract changelog

What changed in the SproutsData API contract that both SDKs are built against, newest
first. Each SDK's own changelog says what it did about it.

The contract is the files in this directory: `openapi.json` (the published `/v1/*` API),
`records.schema.json` (the entity record shapes), `routes.json` (what each operation costs
and how it pages), `error-codes.json`, `retry-policy.json`, `defaults.json`, the tool specs
in `tools/` and the behavioural cases in `conformance/`.

---

## 2026-12-30 — Live public data, `current_role_started`, several run statuses

- **openapi.json**: `marketplace` (off by default) on a search with no category
  (`AutoSearchRequest`), an agent run (`RunRequest`) and an agent run's quote (`QuoteIn`).
  Answers gain `SearchEnvelope.marketplace` and `RunDetail.marketplace`
  (`MarketplaceAnswer`), `RunResult.marketplace` (`MarketplaceSource`), and
  `QuoteOut.marketplace_budget` and `marketplace_budget_usd`. `ResultCategory` gains
  `marketplace`, whose rows hold their source's own `record` (so it has no shape in
  `records.schema.json`), and `DegradationReason` gains `still_running`.
- **openapi.json**: the company and person filter `current_role_started` (a bare
  `DateBound`); `SearchSuggestion.kind` gains `agent`; an agent run's rows say where a value
  SproutsData does not hold came from (`sources`).
- **tools-api.json**: a failed run's `error.reason` (`ToolFailureReason`); a price's `label`;
  `max_usd` on every quote; the run list's `status` takes several, separated by commas;
  `GET /tools/v1/usage` is retired.
- **error-codes.json** (version 12): `credits.free_paused` and `tools.usage_retired`.
- **retry-policy.json** (version 8): `credits.free_paused` is never retried. A search sent
  with `marketplace: true` is decided as `billed`: its live source is charged by its own run,
  which the `Idempotency-Key` does not name. **routes.json** (version 8) says so too.
- **conformance:** `free_paused_is_never_retried`.

---

## 2026-12-30 — An unknown value never loses an answer

- **conformance:** `unknown_enum_member_does_not_break_parsing` also sends a degradation
  `impact` and a `suggestion.kind` no version has heard of. Both must pass through as strings.

---

## 2026-12-29 — Enrichment spends the free marketplace balance

- **Behaviour, no file changed:** enrichment (lookups and jobs) spends the free marketplace
  balance first, then the paid balance, as Tools runs do. It no longer spends the free
  platform balance, so a workspace holding only free platform balance gets `402
  credits.insufficient` on enrichment, though its total is above zero. `POST
  /v1/credits/quote` with `operation: "enrichment"` counts the free marketplace and paid
  balances in `available` and `covered`. Routes, fields, wallet names and prices are
  unchanged.
- **openapi.json** keeps its earlier export: the API's `WalletsOut` description now says
  this, and the next export brings it.

---

## 2026-12-21 — The old domain is gone, mailboxes included

- **public-text.json** (version 4): `brand misspelling` now matches every use of the old
  domain. Its two mailboxes were the last allowed uses; security reports and support now go
  to `security@sproutsdata.ai` and `support@sproutsdata.ai`.
- **fixtures/responses/tools_start_run/not_priced**: `next_step` reads "contact SproutsData
  support", as the API says it now.

---

## 2026-12-17 — The key is `SPROUTSDATA_API_KEY`

- **defaults.json**: `env.api_key` is `SPROUTSDATA_API_KEY` and `env.base_url`
  `SPROUTSDATA_BASE_URL`, the product's name. `SPROUTS_API_KEY` and `SPROUTS_BASE_URL` are
  the deprecated names for both SDKs: still read when the new ones are unset, with a
  warning, until 1.0.

---

## 2026-12-17 — A thin filter is named, not measured

- **openapi.json**: `SparseFilter` (each row of `resolved_search.sparse_filters`) is
  `{filter, label, record_type, no_data}`, as the API sends it since 14 December:
  `populated`, `of` and `share` are gone; `label` is the filter as a person reads it and
  `no_data` says no record holds the field (the filter empties the search). The
  `sparse_filter` degradation's `detail` names the filter instead of measuring it.
- **fixtures/responses/search/thin_filter** and **tools/fixtures/search_thin_filter**: the
  same answers in the new shape, converted by hand from the earlier recordings (the
  API's own wording and labels); to be re-recorded on the next e2e run.

---

## 2026-12-17 — People are looked up at `/v1/entities/people`

- **openapi.json**: `POST /v1/entities/people` (`entities_people`) looks up people.
  `POST /v1/entities/persons` (`entities_persons`) is its old path: unchanged, marked
  `deprecated`, and the same operation on the server (one rate limit, one usage entry, one
  `Idempotency-Key` claim, the same price and scope). A person's `lookup_ref.route` in search
  results is now `/v1/entities/people`.
- **routes.json** and **surface-map.json**: `entities_people`, wrapped as `entities.people`
  in both SDKs. `entities.persons` stays.
- **fixtures/responses/entities_people/**: the `entities_persons` recordings under the new
  path (the same handler answers both); to be re-recorded on the next e2e run.
- **tools/fixtures/**: `lookup_person_employers` and `lookup_found_without_record` expect the
  lookup tool to call `/v1/entities/people`.

---

## 2026-12-09 — US dollars beside every credit figure; a $10 minimum top-up

The product moves from credits to US dollars. One credit was one cent, so nothing stored
changes; every amount the API states gets a dollar twin, an exact decimal string with up to
five decimal places (`"0.00595"`: a price can be a fraction of a cent). The credit fields
stay, unchanged, and are deprecated for 90 days. Codes (`credits.*`), scopes and routes
(`/v1/credits*`) keep their names.

- **openapi.json**: optional `*_usd` twins on `CreditsOut` and each wallet
  (`balance_usd`, `reserved_usd`, `available_usd`, `debt_usd`), `ResponseMeta`
  (`charged_usd`, `balance_usd`), `QuoteOut` (`usd`, `available_usd`), `TransactionOut`
  (`amount_usd`, `balance_after_usd`), agent runs and history rows (`charged_usd`), lists
  (`charged_usd`), relationships (`charged_usd`), enrichment (`charged_usd`, `used_usd`, a
  row's `usd`), usage metrics (`usd`, `total_usd`), top-ups (`balance_usd`, `bonus_usd`) and
  auto top-up (`threshold_usd`, which a request may send instead of `threshold_credits`).
  `CreditPricing` gains required `min_usd` and `max_usd`. A top-up (`CreditPurchaseRequest`,
  `CreditAutoTopupRequest.amount_cents`) is $10 at least (`amount_cents` >= 1000).
- **tools-api.json**: the Tools price (`usd`, `max_usd`), a quote (`max_usd`), a run's
  `cost` (`charged_usd`, `price_usd`) and a group's cheapest tool (`min_usd`).
- **error-codes.json** (version 11): `credits.insufficient` carries `available_usd` and
  `required_usd`, and `credits.free_daily_cap` `daily_cap_usd` and `used_usd`, beside the
  deprecated credit figures. Wording in dollars; no code, status or retry changed.
- **defaults.json** (version 11): `export_headers.charged_usd` (`X-Charged-USD`), what a CSV
  answered at once cost, in dollars; `X-Credits-Charged` is the deprecated figure.
- **surface-map.json** (version 4): the balance group is `balance.*`, and `credits.*` the
  same resource under its deprecated name.
- **tools/messages.json** (version 12): `errors.free_daily_cap` speaks of the free balance and
  adding funds. No key changed.

## 2026-12-09 — the company's name and links in the contract's own text

- **public-text.json** (version 3): a `brand misspelling` pattern. Public text writes the
  company's name as SproutsData, or Sprouts Inc. for the legal entity, and links to
  `sproutsdata.ai`; the two support and security mailboxes keep their addresses. Both SDKs'
  public-text checks read the pattern, so both refuse a misspelling from now on.
- **tools/README.md**: the three tools have the SproutsData MCP server's input schemas and
  result shape; the server serves them as `sproutsdata_search`,
  `sproutsdata_similar_companies` and `sproutsdata_record_lookup`, and the SDKs keep the
  `sprouts_` names.
- **tools/fixtures/**: the two error fixtures' problem `type` URIs follow `docs_base`
  (`https://dashboard.sproutsdata.ai/errors/`).
- **tools-api.json**: the document's title says SproutsData.

No operation, schema, code, message or tool changed.

## 2026-12-08 — the last brand strings say SproutsData

- **error-codes.json** (version 10): `tools.impersonation_not_allowed` says "SproutsData
  staff". No code, status or retry changed.
- **tools/messages.json** (version 11): `errors.connection_unsent` says "Could not reach the
  SproutsData API". No key changed.

## 2026-12-05 — three wallets, a daily cap on free credits, whether a tool can run

- **openapi.json**: `CreditsOut.wallets` (required): the workspace's three wallets, `global`,
  `free_platform` and `free_marketplace` (`WalletsOut`, each a `WalletCreditsOut` with
  `balance`, `reserved` and `available`); the top-level figures are their totals. Search,
  lookups, look-alikes, enrichment, org charts, relationships and agent runs spend free
  platform credits first, Tools runs free marketplace credits; bought credits are global.
  `RunSummary.error_reason` and `RunDetail.error_reason` (optional): why a failed call
  failed, one short sentence safe to show. Descriptions spell the company `SproutsData`.
- **error-codes.json** (version 9): `credits.free_daily_cap` (429, `rate_limit`, never
  retried): a workspace that has never bought credits has spent its daily free allowance for
  an action. `extra` carries `action`, `daily_cap_credits`, `used_credits` and `resets_at`;
  its `Retry-After` is the next UTC midnight. **retry-policy.json** (version 7) raises it at
  once, with a conformance case (`retry/free-daily-cap-is-never-retried`).
- **tools-api.json**: every catalog tool (`ToolSummary`, `ToolDetail`, a group's tools) and
  every quote carries `runnable` and `not_runnable_reason` (`not_priced`, `unavailable` or
  `null`); `available` is `false` too when it cannot run. `ToolPrice.source`: `admin` (a
  price set for the tool) or `catalog` (the Tools service's own price, now every tool's
  default). A Tools run start may answer `429 credits.free_daily_cap`.
- **routes.json** (version 7): a list's items page under `results` (was `items`, which the
  API stopped sending when lists took the standard envelope). `paging.depth_capped` marks the
  cursors the API stops at 10,000 rows (search, look-alikes, lookups, org chart people,
  relationships, agent runs); the others (a list's items, history, the ledger, feedback,
  enrichment jobs, Tools runs) page as far as there are rows. A Tools run start's
  `Idempotency-Key` is `optional`, as the API treats it (the SDKs still always send one).
- **tools/**: `shaping.json` (version 8): patents, trends and academic reports accept `by`
  `id` or `auto` (the same thing, so it is not sent); the four named document categories
  accept `auto` too, and still default to `id` (`auto` caps a call at 50 values).
  `messages.json` (version 9): `documents_conflict_with_application`, a document search
  under the application's baseline filters, which are company and person filters the API
  would refuse there; with a parity fixture. The search tool's `sort` takes at least one
  clause, and a look-alike anchor's `value` at most 512 characters, as the API checks.
- **tools/**, further: `shaping.json` (version 9) `own_message_codes` names the codes a tool
  answers in its own words: `credits.free_daily_cap` gets `messages.json` (version 10)
  `errors.free_daily_cap` (the free daily allowance is used up and resets at 00:00 UTC, the
  next day), `retryable: false` and no `retry_after`, so a model is never told to wait or call
  again (`fixtures/error_free_daily_cap.json`). `domains_alone_categories` (`job_opening`): a
  job opening search may name only `include_domains` or `exclude_domains`, as the API takes it
  (`fixtures/search_job_openings_by_domain.json`).
- **Fixtures**: the credit balance carries `wallets`, and the Tools catalog and quotes
  `runnable`, `not_runnable_reason` and `price.source`, as the API now answers them.

## 2026-12-03 — a tool's name may be long, its id at most 80 characters

- **tools-api.json**: a tool's `{name}` path segment takes up to 78 characters (was 39): the
  API checks the whole id, `<area>/<name>`, against 80, as a run's `tool` is checked.

## 2026-12-03 — one attempt waits 120 seconds for its answer

- **defaults.json** (version 10): `timeout_seconds` 120 (was 60), how long one attempt waits
  for its answer: well past the API's 25-second budget per request and a Tools run start's
  20-second wait, so a slow network or proxy is not taken for a lost answer.

## 2026-12-03 — a wait lasts as long as the work can

- **defaults.json** (version 9): each wait's `deadline_seconds` is now the longest the work
  can run at the API and settle, so `wait()` never gives up on work that can still finish:
  `run_wait` 6,600 (was 900: the longest tier runs 90 minutes), `enrichment_wait` 23,400 (was
  1,800: the API stops a job at 6 hours), `tools_run_wait` 7,800 (was 900: a Tools run may
  take 2 hours). `export_wait` stays 900 (an export job is stopped at 10 minutes). Polling is
  unchanged.

## 2026-12-03 — the Tools API

- **tools-api.json** (new): the Tools API at `/tools/v1/*`, a catalog of data tools run by id
  (`<area>/<name>`), extending openapi.json (its refusals use the same `Problem`). The routes,
  their ids and path parameters are the API's; parameters, bodies and answers are typed. Prices
  are the API's: `price.basis` `per_10_records` or `per_call` (an open string), `record_block`,
  `max_credits`; a quote's `max_credits` is what a run of that input holds. A run's `cost` is 0
  until the run is settled.
- **routes.json** (version 6): ten Tools routes; a run start is `keyed`, its key required
  (the API answers the same run for 24 hours). Deleting a run, its events and the deprecated
  usage route are not wrapped.
- **error-codes.json** (version 8): the `tools.*` codes; the codes a finished run carries in
  its `error` are under `run_codes`, never an HTTP answer.
- **retry-policy.json** (version 6): `tools.not_priced`, `tools.units_mismatch`,
  `tools.too_many_runs`, `tools.spend_cap_exceeded` and `tools.tool_disabled` are never
  retried.
- **surface-map.json** (version 3): the `tools` group. **defaults.json**: `tools_run_wait`.
- **fixtures**: every Tools route, recorded. **conformance**: an unpriced tool is never
  retried; a run start that timed out is repeated with its key.

## 2026-12-03 — invalid keys, unknown org chart companies and reused keys have their own codes

- **openapi.json**: a location filter's place (`GeoPlace`) takes `group`: places sharing
  a group are one place stated in full, and groups are alternatives. A ledger row
  (`TransactionOut`) carries `request_id`, `key_id` and `run_id`. The 401 and 404
  descriptions name the new codes.
- **error-codes.json** (version 7): `auth.invalid_key` (401, `authentication`): a key that
  was sent but is not valid; `auth.unauthorized` is now a missing credential.
  `company.not_found` (404, `not_found`): an org chart for a domain or LinkedIn page no
  company record holds, nothing charged. `idempotency.conflict` (409, `conflict`, never
  retried): an `Idempotency-Key` used the same day for a different request.
  `quota.concurrency_exceeded` also covers four runs at once per workspace.
- **conformance**: three cases, one for each new code.

## 2026-12-02 — a name lookup shows every candidate, in pages

- **openapi.json**: a company or person looked up by name answers every candidate, up to
  10 a value; one record named exactly as asked is the answer on its own. Each result
  (`EntityHit`) carries `query` (the value as sent), `matched_by` (`id`, `domain`,
  `li_url` or `name`), `total` (records the value matches in all) and `has_more` (more
  match than are shown: narrow the value). Each record carries the same `query` and
  `matched_by`, and `match`: `exact`, `contains` (the name holds the words) or `fuzzy` (a
  typo match, only when nothing else matched). A person's value may be
  `{"name", "company"}` (`PersonName`): the employer by domain, LinkedIn company page or
  name, with `by` `name` or `auto`. Every lookup body takes `cursor`: a lookup answers 50
  records a page, never splitting a value, with `has_more` and `next_cursor`; the
  envelope's `total` is the number of values. A value is billed once, however many records
  it shows. Company and person search take `funding_rounds` (`FundingRoundsFilter`).
- **schema-names.json** (version 4): `FundingRound` (a round in `funding_rounds`) is
  generated as `FundingRoundCondition`.
- **routes.json**: `GET /v1/credits/purchases/{purchase_id}/document` (an invoice or
  receipt) is not wrapped: purchases are dashboard-only. The nine `/v1/entities/*` routes
  page by `cursor` in the body (`items`: `results`).
- **fixtures**: re-recorded; `entities_companies/by_name` and
  `entities_persons/by_name_with_employer` are new.
- **tools/sprouts_entity_lookup.json**: a name shows every candidate, each with its
  `match` (prefer `exact`, confirm `fuzzy`); a person's employer goes in `employers`,
  one per id; `cursor` reads the next page; billed once per value found. `companies` is
  a refused argument naming `employers`.
- **tools/shaping.json** (version 7): `matches_max` is 10. A lookup result is `query`,
  `matched_by`, `found`, `total`, `has_more` and `matches` (each keeping its `match`);
  `ambiguous` is gone. The answer carries `total`, `has_more` and `next_cursor`.
- **tools/messages.json** (version 8): rules `employers_person_only`,
  `employers_need_name`, `employers_misaligned`; caveats `fuzzy_matches`,
  `more_candidates_person`, `more_candidates_company`, `more_candidates`.
- **tools/fixtures**: `lookup_ambiguous_name` is `lookup_name_candidates`; new
  `lookup_name_more_candidates`, `lookup_person_employers`, `lookup_fuzzy_suggestion`,
  `lookup_next_page`, `invalid_employers_misaligned`, `invalid_employers_not_person`.

## 2026-12-02 — the search tool defaults to `auto`

- **tools/sprouts_search.json**: `mode` defaults to `auto` (was `fast`), as the API does, so
  a model's sentence keeps the place, size or industry it states; the `mode` text leads with
  `auto` and says `fast` applies only the filters sent. Both modes are described as answering
  in a few seconds. A document search's paragraph says the company and person `filters` do
  not apply to it (the tool still refuses them: `rules.documents_take_no_filters`).
- **tools/shaping.json** (version 6): `filters_from_words`, the filters a `fast` search takes
  from the words themselves (`keywords`, `person_keywords`). `parser_not_run` now fires when
  nothing beyond them was applied (**tools/README.md**): it never fired before, because a
  `fast` search always resolves its keywords.
- **tools/messages.json** (version 7): `caveats.anchors_unreported` names the anchors sent by
  domain or LinkedIn URL (`{names}`, was `{count}`) and fires only when there are some: the
  API now says what each company name became (`resolved_search.anchor_matches`, with an
  `anchor_not_exact` degradation when it is not exact), but still not whether a domain or
  LinkedIn anchor resolved. `interpreted_as` carries `anchor_matches` when there are some
  (**tools/README.md**, **fixtures/similar_anchor_matches.json**), and
  **tools/sprouts_similar.json** says so.

---

## 2026-12-01 — a search hit says how to look itself up; two new refusals

- **openapi.json**: `SearchHit.lookup_ref` (`LookupRef`: `route`, `by`, `id`) is the lookup
  that opens the row again: a company by its domain (else its LinkedIn page), a person by
  LinkedIn URL, a document by its `id` on its own route. Null when the row carries none.
  It is worked out before `fields` are applied, so a narrowed row stays lookable.
- **error-codes.json** (version 6): `auth.browser_key` (403): an API key sent from a browser,
  now refused saying so (it was the generic `401 auth.unauthorized`).
  `similar.anchor_not_found` (422): no anchor of a look-alike search is in the index; anchors
  are only looked up there, never fetched.
- **schema-names.json** (version 3): `LookupRef` is generated as `SearchHitLookupRef`.

## 2026-12-01 — one shape for records, `by` and list answers; routing has its own codes

- **openapi.json**: saved lists name a record `{category, id}` (was `entity_category` /
  `entity_id`) in `ItemRef`, `ListCreate`, `SavedListView` and `SavedItemView`.
  `ListsResponse` and `ListItemsResponse` are the standard envelope (`results`, `total`,
  `has_more`, `next_cursor`, `meta`); a page of items keeps `saved_list` beside its rows and
  says what it cost in `meta.credits_charged` (was a top-level `credits_charged`). `by`
  takes one vocabulary on every lookup-style body and defaults to `auto`: `CompanyBy` and
  `PersonBy` gain `id` (record ids, which an omitted `by` used to mean); `DocumentBy` gains
  `auto` (ids when every value is a `d1_...` id, names otherwise) and is the named
  documents' default (was `name`); `DocumentIdBy` (`auto`, `id`) is new on the id-only
  documents; `AnchorBy` gains `auto`, the anchor's default (was `domain`);
  `RelationshipInstitution.by` takes `id` in place of `inst_key`. A `404` may be
  `route.not_found`.
- **error-codes.json** (version 5): `route.not_found` (404, `not_found`) and
  `method.not_allowed` (405, `invalid_request`), the routing refusals that were
  `request.invalid`.
- **fixtures/**, **conformance/**: the list recordings and cases take the new shapes.

## 2026-12-01 — the key's environment variable is `SPROUTS_API_KEY`

- **defaults.json** (version 7): `env.api_key` is `SPROUTS_API_KEY` and `env.base_url`
  `SPROUTS_BASE_URL`, the names the docs, the dashboard's code samples and the MCP server
  already use. Both SDKs read `SPROUTSDATA_API_KEY` and `SPROUTSDATA_BASE_URL` as the
  deprecated names, with a warning, until 1.0; the JS SDK no longer reads `DSP_API_KEY` or
  `DSP_BASE_URL`.

## 2026-11-30 — agent runs: a start is a new run, progress, rows while a run goes

- **openapi.json**: `POST /v1/agents/runs` reads no `Idempotency-Key`: every start is a new
  run. `RunResult.progress` (`RunProgress`: `stage`, `percent`, `eta_seconds`, `rows`) says
  how far a run has got; the event stream sends the same object as `progress` events, which
  replace `rows.preliminary` (a run started before the change still replays it).
  `RunResultsEnvelope.partial`: `/results` serves the rows checked so far while a run goes,
  and reading them makes a later cancel charged the run's tier. The `lock_filters`
  description says how a locked search in `auto` is run and billed.
- **routes.json** (version 5): `runs_create` is `billed` with idempotency `none` (it was
  `keyed`, `required`), so a start whose work may have run is raised, never repeated, and
  the `billed` class covers work charged as it runs. `runs_results` paging is `open_ended`:
  a walk goes on only while `has_more` is true, since a running run always hands back a
  cursor to read on from later.
- **conformance/**: three cases for a run start (a `503` retried without a key; a read
  timeout and the API's own `504` raised with a note that a run may have started); the
  concurrency case no longer says the route is keyed.

## 2026-11-28 — work that may have run is not repeated where a repeat could pay twice

- **retry-policy.json** (version 5): every row says whether the work may have run although
  no success came back (`may_have_run`): a request sent with no answer, a `500`, and the
  API's own `504` (`upstream.timeout`), which can come after a charge. Where it may have
  run, a `billed` call is now raised, not repeated: those routes (adding a list's items,
  reading them, both exports) charge for the records they show before they unlock them and
  read no key, so a repeat could charge again. A `503` or a `429` is still retried. The
  comment's billing facts are corrected: a billed call is not always charged as its last
  step, and the API's timeout does not mean nothing was charged.
- **retry-policy.json**: once a `keyed` call's retries run out on work that may have run,
  the error carries the key it sent, so a repeat the caller sends is charged once too.
  `conformance/` gains `expect.error.idempotency_key` and four cases (a billed `500` and
  `upstream.timeout` raised, a billed `429` retried, a keyed call's key on its error); the
  case retrying a billed call after the API's timeout is gone.
- **routes.json** (version 4) and **error-codes.json** (version 4): the `billed` class and
  the `internal` and `upstream.timeout` codes say what is now true.
- **tools/shaping.json** (version 5): `internal` and `upstream_timeout` are no longer
  `retryable_concepts`: every tool is charged, and calling one again sends a new request with
  a new key. `may_have_run_concepts` names them, and their message gains
  `errors.may_have_run` (**tools/messages.json**, version 6), which also rewords
  `timeout_sent` and `connection_sent`: the client's own retries are spent by then, so "it
  was not repeated" was not true.
- **defaults.json** (version 6): `idempotency_key_pattern`, what the API takes as an
  Idempotency-Key: 1 to 120 letters, digits or `._:-` (the SDKs took 1 to 255 printable
  characters, so a key the API refuses, or one outside ASCII that cannot be sent in a header,
  failed only on the wire).
- **tools/messages.json** and **tools/README.md**: a row is partial when its `unmet` is not
  empty **or** its `match_score` is below 1. `caveats.partial_rows_unknown_exact` is the
  caveat when the response has no `total_exact`, which used to read "0 rows meet all of it".
  `fixtures/search_partial_by_score.json` is new.
- **public-text.json** (version 2): the hashed words are gone (a short list of hashed words
  is easy to reverse); each SDK reads the denied words from a secret, and a word matches
  inside longer words too. `ticket` is any project key, not two named ones (a licence's id,
  `MPL-2.0`, is not one);
  `service source path` also takes the form with backquotes.
- **openapi.json** and **models.json**: re-exported at the same backend commit; the only
  change is a ticket key dropped from two descriptions (`credits_charged`).
- **fixtures**: a recorded `next_cursor` (and the `cursor` a request sends back) is an
  opaque `cursor-<hash>`, the same for the same cursor, and a recorded `parser_version`
  names no service: the server's cursors carry a readable payload that did. The
  enrichment test inputs' `external_id` markers are `CACHED_<n>` and `SLOW_<n>`.

## 2026-11-27 — partial matches; search defaults to `auto`; whole records are paid for once

- **openapi.json**: a company or person search (and an `auto` search answered with companies
  or people) returns, after the rows meeting every filter, the rows meeting part of it,
  ranked by how much they meet. It is on by default; `partial_matches: false` asks for exact
  matches only. Each row says which filters it meets in full (`matched_filters`), how much it
  meets (`match_score`, 1 for every filter) and, on a partial row, each filter it misses and
  how (`unmet`, new schema `UnmetFilter`). A page gains `total_exact`, the rows meeting every
  filter; `total` counts both. Partial rows are charged like any other row.
- **openapi.json**: a search sent without `mode` is now read in `auto` mode and billed as
  an AI search (it was `fast`). `fast` now reads the words only for what they are about
  (keywords, a description matched by meaning, people's titles or skills; a document's
  topic) and sets no other filter, so hard constraints go in `filters`.
- **openapi.json**: `AddItemsResponse` and `ListItemsResponse` gain `credits_charged`. The
  first time a workspace sees a record whole (through a lookup, a saved list or an export)
  it pays the lookup price, and the record stays unlocked for 90 days by any of those
  routes. What is due is checked first: too few credits is a `402` and nothing is added,
  shown or exported. Card fields stay free.
- **openapi.json**: `re_enrich` says which repeats are free: a value already found for the
  same LinkedIn profile or SproutsData record. A row sent with only a name and company is
  looked up, and charged, each time.
- Not in the document, but part of the contract: reading saved lists and their exports
  needs the `dsp.lists.read` scope, and changing them `dsp.lists.write`. Keys made without
  choosing scopes now get both. Whole records go only to a paid workspace calling with
  `dsp.entities.read`; anything else gets the search-row fields.

## 2026-11-25 — blank queries, protected headers, sealed company ids

- **defaults.json** (version 4): `owned_headers` and `forbidden_headers`, the headers a
  client sets itself (now with `content-type` and `last-event-id`) and the ones it never
  sends, so both SDKs refuse the same default headers.
- **tools/messages.json** (version 4): `rules.query_blank`. A `query` of only whitespace
  beside filters is refused, not dropped: the API refuses a blank query whatever comes with
  it. `caveats.search_ids_not_found` names a company row's sealed id as well as a person
  row's hash.
- **tools/shaping.json**: `search_id_pattern` matches a company row's sealed `d1_…` id too.
- **tools**: the search and lookup descriptions say a company row's `id` is a sealed
  reference, not a lookup key. A look-alike row is matched to a domain anchor by its own
  `domain` only, and `anchors_removed` names it by that domain. The search, look-alike and
  lookup fixtures carry sealed company ids; `invalid_blank_query_with_filters` is new.
- **tools/README.md**: a redirect is raised to the application (its base URL is wrong), as a
  401, 403 or 402 is, instead of being returned to the model.

## 2026-11-25 — a gateway's answer is not the API's

- **retry-policy.json** (version 4): the API's own `504` (`upstream.timeout`: the work was
  abandoned before any charge) is retried for `safe`, `billed` and `keyed` calls and raised
  for `once` calls, where a write may have landed. A `504` without that code comes from a
  gateway in front of the API, which stopped waiting while the API may still be working:
  like a `408` or `502`, it is retried only where a repeat is free (`safe`) or recognised
  by its Idempotency-Key (`keyed`). `503` alone stays always retried.
- **error-codes.json** (version 3): new concept `gateway` for a `408`, `502` or `504`
  without a code. A `502` was `service_unavailable` ("nothing was charged") and a code-less
  `504` `upstream_timeout` ("abandoned, not charged"): promises only the API can make.
- **tools/shaping.json** (version 3): `retryable_concepts`. A tool error is `retryable` by
  concept, so `credits.refused` and `quota.concurrency_exceeded`, whose codes say a repeat
  cannot help, are no longer offered to a model as retryable.
- **conformance**: six cases for the above, and `expect.error.message_contains`.
- **public-text.json** (new): what public text in this directory and in both SDKs may not
  say. The descriptions in `openapi.json` and `records.schema.json` no longer name the
  services behind the API, and the documents no longer carry `x-source`.

## 2026-11-24 — enrichment, idempotent billed calls, every error code

- **Enrichment**: `/v1/enrichment/*`. A job (`POST /v1/enrichment/jobs`, 202, an
  `Idempotency-Key` required) is followed to its rows; a lookup of a few rows is answered
  in the call. Each field has its own price (an email 1 credit, a phone number 9), a request
  holds at most 30,000 credits, only values newly found are charged (`values_found`), and a
  field with no value says why (`reason`). Scopes `dsp.enrichment.read` and `.write`.
- **Idempotent billed calls**: search, look-alikes, the entity lookups, relationships and
  the org chart read an optional `Idempotency-Key`; a call repeated with its key is charged
  once. In `routes.json` every billed operation is `keyed`, and none is `billed`.
- **Org chart people**: `POST /v1/org-chart/people`, the people one org chart cell counts.
- **Search**: deep search is gone (`mode` is `fast` or `auto`; agent runs do that work).
  `lock_filters` and `fields` on every search body; `resolved_search.read_as` and
  `anchor_matches`; document filters `topic`, `topic_description`, `languages`,
  `inventors`, `authors`, `company_city` and the trend fields; a funding search's
  `investors` takes `match_all`.
- **Effort** is `quick`, `basic`, `standard`, `detailed`, `maximum` or `auto`; the earlier
  names are still read. An agent run needs only its question.
- **error-codes.json**: every code the API sends an API key is mapped (44). New concepts
  `results_expired` (410), `concurrency_limit` and `credits_refused`.
- **retry-policy.json** (version 3): a row may match on the problem's `code`;
  `quota.concurrency_exceeded` and `credits.refused` are never retried, and neither is 410.
- **Not wrapped** (`routes.json`, each with its reason): the dashboard's institution
  type-ahead and its credit purchase routes.

## 2026-11-17 — every key is live; empty answers explained

- Test keys are retired: keys are `sk_dsp_live_…`, and `environment` on responses is a
  deprecated constant, `"live"`.
- `POST /v1/credits/quote`: what a call would cost, free.
- An empty first page says why (`degradation` `no_match`), a `relax` suggestion names the
  filters whose removal alone finds records, and thin filters are named (`sparse_filter`).
- `meta.credits_balance`: the credits left after the call. `next_step` on every problem:
  what to do now.

## 2026-11-11 — the current API

The contract was rebuilt for the current API: 50 operations; keys exchanged for short-lived
tokens; credits charged as the last step of the work; the entity record shapes in the new
`records.schema.json`; `routes.json` v2 (each operation's cost class, response kind,
idempotency and paging); `error-codes.json` v2; the conformance cases validated against
`openapi.json`. The earlier contract is not a base for anything above.

Before 2026-11-11 the SDKs were built against an earlier version of the API; each SDK's
changelog keeps that history.
