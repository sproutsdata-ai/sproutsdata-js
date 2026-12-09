# Tool specs

The three SproutsData tools as data: what a model is told, what it may send, and
what it gets back (contract 02 §12). The Python SDK's `sproutsdata.tools` and the
JS SDK's `sproutsdata/tools` are both built from these files, and the JS SDK
vendors them byte for byte. The input schemas are the SproutsData MCP
server's too. It serves the tools as `sproutsdata_search`, `sproutsdata_similar_companies`
and `sproutsdata_record_lookup`; both SDKs keep the `sprouts_` names, one name per contract.

| File | What it holds |
|---|---|
| `sprouts_search.json`, `sprouts_similar.json`, `sprouts_entity_lookup.json` | One tool each: `name`, `description`, `description_hints`, `refused_arguments`, `input_schema`, and the generated `strict_input_schema` |
| `shaping.json` | The numbers and tables results are shaped with |
| `messages.json` | Every sentence the tools modules write themselves: validation and rule refusals, caveats, and errors with no problem document to quote |
| `fixtures/` | Cross-language parity cases: arguments, a canned response, the expected request and the expected result |

Edit a tool file or a shared file, then regenerate:

```bash
python -m scripts.gen_tool_schemas           # strict schemas + src/sproutsdata/tools/specs/
python -m scripts.gen_tool_schemas --check    # CI: fails while either is stale
```

## Tool files

- **`description`** is a prompt, not documentation. It carries what a result
  means — `total_is_estimate` makes `total` a floor, `has_more` means more pages,
  an empty result is not proof of absence — the live filter vocabulary, and the
  cost. Example values must come from `/v1/search/filters/*`; the seven
  seniority levels and the `governance_level` / `employment_type` values are
  spelled out.
- **`description_hints`** maps a tool name to a sentence appended to the
  description only when that tool is in the same toolset, separated by a blank
  line, in file order. A description never names a tool the model cannot call.
- **`refused_arguments`** maps a name a model is likely to send but the tool
  does not take (`page`, `offset`, a retired argument) to the sentence it is
  refused with. A refused name is reported before any schema problem.
- **`input_schema`** is the loose JSON Schema, used for validation, Anthropic,
  and OpenAI with `strict: false`. It uses only `type`, `enum`, `properties`,
  `required`, `additionalProperties: false`, `items`, `minLength`/`maxLength`,
  `minItems`/`maxItems`, `minimum`/`maximum` and `default`.
- **`strict_input_schema`** is generated for OpenAI strict mode: every property
  listed in `required`, every optional one made nullable (`null` added to `type`,
  and to `enum` where there is one), `additionalProperties: false` on every
  object, and every other keyword moved into the description as a sentence. A
  model in strict mode sends `null` for an argument it does not use, and the
  runtime treats `null` as "not set".

## Running a call

1. **Arguments** — a JSON string (OpenAI), an object (Anthropic), `""` or nothing
   (an empty object). A string is read as `JSON.parse` reads it: `NaN`,
   `Infinity` and `-Infinity` are not JSON and are refused as `not_json`.
   Numbers are IEEE-754 doubles in either form, so an integer beyond 2^53 is
   read as its nearest double (one beyond the double range as infinite).
   Integers that large are not supported as arguments; reading them this way
   keeps one input to one request in both languages. `null` members are then
   removed at every depth.
2. **Refused names**, then **schema validation** against the model's schema
   (the input schema minus any `fixed` arguments). Two coercions only, both the
   MCP server's: an integer written as a string of ASCII digits, optionally
   signed with `-` and surrounded by whitespace, becomes the integer (read as a
   number is in step 1), and a bare string where a list of strings belongs
   becomes a one-item list. "Whitespace" here and in step 4 is what
   ECMAScript's `String.prototype.trim` removes: the `WhiteSpace` and
   `LineTerminator` code points (tab, line feed, vertical tab, form feed,
   carriage return, U+FEFF, U+2028, U+2029 and the `Zs` category).
   Every problem is reported as `path: problem` — the path dotted, array indices
   as numbers, the root as `arguments` — in this order: refused names, then for
   each object its unknown keys (input order), its missing required keys (schema
   order), then its properties (schema order), recursively.
3. **Developer settings** — `defaults` under the model's arguments, `fixed` over
   them, then each `default` from the full input schema for whatever is still
   absent (inside objects that exist; a default never conjures its parent).
4. **Rules** (`messages.json` → `rules`), the first that applies refusing the
   call: search needs `query` or `filters` (`needs_query_or_filters`), where a
   `filters` that is `{}` once nulls are removed and a `query` that is empty or
   only whitespace both count as absent, except that a category in `shaping.json`
   → `domains_alone_categories` (`job_opening`, as the API takes it) may name only
   `include_domains` or `exclude_domains`; a `query` of only whitespace beside
   filters is refused (`query_blank`), not dropped: the API refuses it;
   `category: "auto"` needs a `query`, `mode: "auto"`, and no filters, domains
   or `sort` (an empty `sort` too), and cannot run under
   baseline filters; domain lists need a domain category; a document category
   takes no `filters` (they are company and person filters:
   `documents_take_no_filters`), cannot run under baseline filters, which are
   company and person filters too (`documents_conflict_with_application`), and
   takes no `partial_matches` (`partial_matches_entities_only`); a sort field may appear once; a lookup `by`
   must be one the category accepts (`shaping.json` → `lookup_by`); a lookup's
   `employers` is for `person` only (`employers_person_only`), with `by` `name` or
   `auto` once defaulted (`employers_need_name`), and holds one entry per id
   (`employers_misaligned`).
5. **Baseline filters** merge into the model's per sub-key: a filter the model
   did not set is added whole; one it did set keeps its own keys, and takes the
   application's value for every key the application sets. Each key whose value
   changed adds an `application_filter` caveat. Only `company` and `person`
   searches take them (`auto` and the document categories are refused under them).
6. **Row cap** — `limit` above the toolset's `max_results` (1–25, default 25) is
   lowered to it, with a `limit_capped` caveat when the model asked explicitly.
7. **The request.** Search sends `mode`, `category` (`auto` included), `limit`
   and whatever else was given; `fields` is never sent: the API answers every field
   without it, and the tools project rows themselves (`shaping.json`), the same way
   for every category. Look-alike sends each anchor with its `by` and
   `weight`, and no `category` (companies are the only one). Lookup sends `ids`,
   and `by` when given or when the category has a default (`auto` for company and
   person, `id` for the four named document categories, whose server default,
   `auto`, would cap the call at 50 values as a name search does, where ids take
   100). Patents, trends and academic reports accept `id` or `auto`, which are
   the same, and are sent no `by`. An id with an employer (its `employers`
   entry, trimmed, not empty) is sent as `{"name": id, "company": employer}`, the
   others as they are. `fields` is sent for document categories and applied to the
   records returned for company and person, whose lookups take none. `cursor` is
   sent as given.

## Result shape

Search and look-alike:

```json
{
  "results": [{"id": "…", "category": "company", "account_name": "…", "technology": ["HubSpot", "…", "… +19 more"], "lookup": {"by": "domain", "value": "…"}}],
  "total": 13137,
  "total_exact": 13020,
  "total_is_estimate": false,
  "has_more": true,
  "next_cursor": "…",
  "interpreted_as": {"filters": {}, "source": "parser", "conflicts": []},
  "caveats": ["vector_coverage_incomplete: … (impact: recall)"],
  "suggestion": null,
  "request_id": "…"
}
```

- **Rows** are projected to `default_projection` for `company` and `person`, or
  to the requested `fields` plus `identity_fields`; other categories keep every
  field. `null`, `""`, `[]` and `{}` are dropped at every depth, strings are cut
  at `text_max_chars` Unicode code points plus `ellipsis`, and lists are capped
  at `list_max_entries` plus a `more_marker`. Before the cap, strings that match
  a value the request asked for move to the front, case-insensitively, in a
  stable partition. "Asked for" is every literal in the effective filters and in
  `resolved_search.filters` under the same field name: a string, a list of
  strings, or an object's `include` list.
- **A partial row** (one with a non-empty `unmet`, or a `match_score` below 1: it
  meets only part of the search) keeps the fields in `shaping.json` → `partial_row_fields`
  (`matched_filters`, `match_score`, `unmet`) whatever the projection, compacted
  like any other, after its projected fields. An exact row keeps none of them: it
  meets every filter in `interpreted_as`.
- **`total_exact`**, the rows meeting every filter, follows `total` when the
  response has it (a company or person search with partial matches on), and is
  absent otherwise. `total` counts the partial rows too.
- **`lookup`** is added to a row when the lookup tool is in the toolset:
  `{"by": "domain", "value": domain}` for a company with a domain, otherwise
  `{"by": "li_url", "value": linkedin_url}` for a company or person with one, and
  for a document row with a sealed `d1_...` id, `{"by": "id", "value": id}`
  (`{"value": id}` for patents, trends and academic reports, whose lookups take
  no `by`). A company or person row without either gets none, and a
  `rows_without_lookup` caveat counts them.
- **`interpreted_as`** is `resolved_search` as `{filters, source, conflicts}`
  (`source` is `filters_source`; a look-alike's `anchors` and `combine`, listed
  in `shaping.json` → `resolved_filters_skipped`, are left out of `filters`),
  and `{"filters": {}, "source": "none", "conflicts": []}` when the response had
  none. It is never dropped. When `resolved_search.sparse_filters` is non-empty,
  it is added as is under `sparse_filters` (`{filter, record_type, populated,
  of, share}`, thinnest first); otherwise the key is absent. Likewise, when
  `resolved_search.anchor_matches` is non-empty (a look-alike's company names, each with
  the company it became and whether that is `exact`), it is added as is under
  `anchor_matches`.
- **`caveats`**, in order: each degradation as `"<reason>: <detail> (impact:
  <impact>)"`; `parser_not_run` when the call sent a `query` and `resolved_search` has
  `parser_version` `"none"` (or empty) and no filters beyond the ones a `fast`
  search takes from the words themselves (`shaping.json` → `filters_from_words`:
  its keywords), so a place, size or industry left in the words is reported as not
  applied; `partial_rows` when any row
  shown is partial (how many, of how many shown, and `total_exact`; when the response
  has no `total_exact`, `partial_rows_unknown_exact`, which leaves the exact count out
  rather than claim none);
  then the call's own, in
  this order — `application_filter` (one per replaced key), `anchors_unreported`
  (more than one anchor, and some sent by domain or LinkedIn URL: the API reports
  only what a company name became), `anchors_by_name`, `anchors_zero_weight`,
  `limit_capped`, `anchors_removed` — and last `rows_without_lookup`. The
  `anchors_*` caveats come before `limit_capped` because they describe the
  arguments, and `anchors_removed` after it because it describes the response
  (`fixtures/similar_caveat_order.json` pins the order).
- **Look-alike** removes a row whose own `domain`, normalised — lower-case,
  scheme, `www.` and path removed — equals a `by: "domain"` anchor's, and names
  it by that domain in `anchors_removed`. A row's `id` is never matched: a company
  row's `id` is a sealed reference, not its domain.
- **`suggestion`** is the response's, with empty members dropped, or `null`.

Lookup:

```json
{
  "results": [{"query": "Mercury", "matched_by": "name", "found": true, "total": 4, "has_more": false, "matches": [{"…": "…", "match": "contains"}]}],
  "total": 1,
  "has_more": false,
  "next_cursor": null,
  "caveats": [],
  "request_id": "…"
}
```

Every value is answered, found ones first, by `query` (the value as sent: a person's
name without its employer) with `matched_by` (`id`, `domain`, `li_url`, `name`, or
`null` when the answer does not say), `found`, `total` (records the value matches in
all) and `has_more` (more match than are shown). `matches` holds at most
`matches_max` records, shaped like rows without the API's per-record `query` and
`matched_by` (the result carries them once), each keeping its `match` (`exact`,
`contains`, `fuzzy`) when the answer gives one, plus a `more_marker` when there were
more. `total`, `has_more` and `next_cursor` are the answer's: values in the lookup,
and whether a next page (the same request with `cursor`) holds more. `found: true`
with an empty `matches` is a record that resolved but did not come back
(`record_unavailable`), never a miss.

Caveats, in this order after the degradations: for a company or person lookup
without `by` (so `auto`), misses that match `search_id_pattern` (a company row's
sealed id or a person row's hash) add `search_ids_not_found`; `record_unavailable`;
`fuzzy_matches`, naming each value with a `fuzzy` record; and, naming each value with
`has_more`, `more_candidates_person` for a person lookup, `more_candidates_company` for
a company lookup, else `more_candidates`.

## Errors

```json
{"error": {"code": "…", "message": "…", "retryable": false, "retry_after": null, "field_errors": [], "request_id": null}}
```

All six keys, always. Returned, never raised: invalid arguments
(`invalid_arguments`; schema problems in `field_errors` under a summary
`message`, a rule refusal as the `message`), an unknown tool (`unknown_tool`),
and every API failure except the three below — `code` is the problem
document's, or `http.<status>` without one; `message` its `detail`, else its
`title`, else `HTTP <status>`, followed by its `next_step` (one sentence on what
to do now) after a space when it has one; `field_errors` its `errors` as `path: msg`
with a leading `body` or `query` segment dropped (`msg` defaults to `invalid`);
`retry_after` in seconds. `retryable` is true when the answer's concept
(`error-codes.json`: by its code, else by its status) is in `shaping.json` →
`retryable_concepts`: a rate limit or an unavailable service, which the API
answers before any work begins. Every tool here is charged, and calling a tool
again sends a new request with a new `Idempotency-Key`, so nothing that may have
run is retryable: an internal error or the API's own `upstream.timeout` (concepts
in `may_have_run_concepts`, whose message gains `errors.may_have_run`), a gateway's
answer (concept `gateway`: a 408, a 502, or a 504 without the API's code;
`gateway_no_answer`), and a timeout (`timeout`) or dropped connection
(`connection_error`) after the request was sent. The SDK's own retries resend the
call's key and are charged once; by the time a tool reports one of these, those
retries are spent. A code that says a repeat cannot help (`quota.concurrency_exceeded`,
`credits.refused`) has its own concept and is not retryable. A code in `shaping.json` →
`own_message_codes` is answered in the tool's own words instead (the `messages.json`
→ `errors` entry it names), with `retryable: false`, `retry_after: null` and no
`field_errors`, keeping its `code` and `request_id`: `credits.free_daily_cap`, a
workspace that has spent its free daily allowance, which the API answers as a 429
whose `Retry-After` and next step say to wait until 00:00 UTC. A model is told the
allowance is used up and resets the next day, never to wait or call again. A free tool would need
its own list. A request that never left is
retryable. An unreadable success is `response_invalid`.

Raised to the application: 401, 403 and 402 (a frozen wallet included), a
redirect (the client's base URL is not the API's), and the configuration errors a
client raises before any call. A model can fix none of them.

## Canonical JSON

A result is handed to a model, and compared by the fixtures, in one form — the
text `JSON.stringify` writes once every object's keys are sorted:

- **Objects**: keys sorted by Unicode code point (not UTF-16 code unit), no
  whitespace anywhere, separators `,` and `:`.
- **Strings**: `"` and `\` escaped with a backslash; U+0008, U+0009, U+000A,
  U+000C and U+000D as `\b`, `\t`, `\n`, `\f`, `\r`; every other code point
  below U+0020 as `\u00XX` with lower-case hex. Every other character is
  written as itself — non-ASCII, U+007F, U+2028 and U+2029 included — except a
  lone surrogate (U+D800–U+DFFF not part of a high-then-low pair), which is
  written as `\uXXXX` with lower-case hex, as ES2019's well-formed
  `JSON.stringify` does. A string is read as UTF-16 first: a high surrogate
  followed by a low one is one character.
- **Numbers** as ECMAScript's `Number::toString` writes them, from the
  shortest digit string that round-trips to the same double: decimal notation
  when 10^-6 ≤ |x| < 10^21 (`0.00001`, `1.5`, `123000000000000000000`), exponent
  notation otherwise (`5e-7`, `1.5e-10`, `1e+21`, `1.23e+22`); an integral value
  has no fraction (`5000000.0` is `5000000`, `100.0` is `100`), and `-0` is
  `0`. An integer is written as the double nearest to it, so one beyond 2^53
  may lose digits, exactly as it would in JavaScript. `NaN`, `Infinity` and an
  integer beyond the double range have no JSON form and are refused.
- `true`, `false` and `null` as themselves.

## Fixtures

Each file in `fixtures/`:

| Key | Meaning |
|---|---|
| `description` | What the case shows |
| `tool` | The tool name called |
| `options` | Toolset options, in Python spelling (`max_results`, `baseline_filters`, `fixed`, `defaults`, `include`); the JS runner maps them to its own case |
| `arguments` | What the model sent |
| `response` | The canned HTTP response (`status`, `headers`, `body`), or `null` when nothing may be sent |
| `expected_request` | `method`, `path` (after the base URL) and JSON `body`, or `null` |
| `expected_output` | The result. Its canonical JSON must equal the implementation's byte for byte |

Run each case with retries disabled, so a retryable status is returned rather
than retried.
