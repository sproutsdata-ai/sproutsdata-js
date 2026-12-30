# Changelog

## 0.4.0 — 2026-12-30

- **Requires `sproutsdata` 0.4** (the peer range is now `>=0.4.0 <0.5.0`). Upgrade the two
  together. The code is unchanged.

## 0.3.1 — 2026-12-24

- The package metadata's contact address is `support@sproutsdata.ai`, off the old domain. The
  code is unchanged.

## 0.3.0 — 2026-12-17

- **Requires `sproutsdata` 0.3** (the peer range is now `>=0.3.0 <0.4.0`). Upgrade the two
  together.
- The README and examples read the key from `SPROUTSDATA_API_KEY` (and `SPROUTSDATA_BASE_URL`),
  the name `sproutsdata` now reads; `SPROUTS_API_KEY` still works, with a deprecation warning,
  until 1.0.

## 0.2.0 — 2026-12-15

- **Requires `sproutsdata` 0.2** (the peer range is now `>=0.2.0 <0.3.0`), which prices
  everything in US dollars. Upgrade the two together. The docs say `InsufficientFundsError`, the new name of
  `InsufficientCreditsError` (the same class), and `meta.charged_usd`.

## 0.1.1 — 2026-12-09

- Doc comments, the README and the package metadata write the company's name as
  SproutsData (`description`, and a new `author`, `SproutsData`). The README says the
  SproutsData MCP server shares the tools' input schemas and result shape and serves
  them as `sproutsdata_search`, `sproutsdata_similar_companies` and
  `sproutsdata_record_lookup`. Wording only. Requires `sproutsdata` 0.1 as before.

## 0.1.0 — 2026-12-05

- The lookup tool shows every candidate a name matches, up to 10, each with how it
  matched (`match`), and how many match in all (`total`, `has_more`); it takes a
  person's employers (`employers`, one per id) and pages by `cursor`. Lookups are
  billed once per value found.
- The search tool defaults to `auto` (was `fast`), so a place, size or industry in the
  model's `query` is applied as a filter.
- Requires `sproutsdata` 0.1 (`>=0.1.0 <0.2.0`): the adapter imports what 0.0.1 does not
  have, so it no longer installs beside it.
- Built on the realigned `sproutsdata` client: `sproutsDataTools()` resolves its
  client with `sproutsdata/tools`' `resolveClient`, so a client you pass is used
  as it is, and connection settings beside it throw `ClientValidationError`.
- `raiseSproutsDataErrors` recognises the application errors with
  `sproutsdata/tools`' own check, including errors from a second copy of the
  package.
- The `X-SproutsData-Client` header is no longer sent.
- Tool results no longer carry `environment`: test keys were retired, so every
  answer is a live one.
- Requires Node.js 22.12.0 or later.
- Partial matches: the search tool takes `partial_matches`, keeps a partial row's
  `unmet`, `matched_filters` and `match_score`, returns `total_exact`, and adds a
  `partial_rows` caveat so a model reports close matches as such.
- The tools inherit the SDK's error and look-alike changes: nothing whose work may have run
  is retryable (a gateway's answer, a timeout after sending, a 500, the API's own timeout:
  every tool is charged, and a new call is a new request), nor are a refused credit hold and
  a concurrency limit, a redirect is thrown to the application, and an anchor among the
  look-alikes is recognised by its domain.

## 0.0.1 — 2026-10-14

The first public release of `@sproutsdata.ai/ai-sdk`: the SproutsData tools for the
Vercel AI SDK. Until 1.0, a minor version may include breaking changes; each
one will be listed here.

### Included

- `sproutsDataTools()` returns the three SproutsData tools (`sprouts_search`,
  `sprouts_similar`, `sprouts_entity_lookup`), with the same names, schemas and
  results as the SproutsData MCP server and the SDK's `sproutsdata/tools`.
- `raiseSproutsDataErrors()`, a stop condition that makes a rejected key, a
  missing scope or an empty credit balance (401, 403, 402) reject
  `generateText` / `streamText`, instead of reaching the model as a tool error.
- `sproutsdata` (`>=0.0.1 <0.1.0`) and `ai` (`^7.0.0`) are peer dependencies.
  Node.js 22.12 or later.
