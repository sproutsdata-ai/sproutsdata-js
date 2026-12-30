# Balance and usage history

Everything is priced in US dollars. Every `*_usd` field is an exact decimal
string (`"0.00595"`, never a float): a price can be a fraction of a cent, so
compare and add them with `usdToMilli` (below) or a decimal library, not
`Number`. The older `credits` figures are still sent beside them for now; one
credit is one cent.

Two free resources, both needing a key with `dsp.usage.read`:

- **`client.balance`**: the workspace's balance, the ledger of every charge and
  payment behind it, and what a call would cost. (`client.credits` is the same
  object under its deprecated name.)
- **`client.history`**: the workspace's individual calls, with what was asked,
  what it cost and how long it took, and daily totals.

## The balance

```ts
import { canAffordUsd, formatUsd, usdToMilli } from 'sproutsdata';

const balance = await client.balance.retrieve();
console.log(balance.balance_usd, balance.reserved_usd, balance.available_usd, balance.debt_usd);
console.log(balance.status, balance.has_paid, balance.rate_card, balance.stale);

if (!canAffordUsd(balance, '0.50')) console.warn('Less than $0.50 available');
if (balance.available_usd !== null) console.log(formatUsd(usdToMilli(balance.available_usd), 'balance')); // "$9.48"
```

| Field | Meaning |
|---|---|
| `balance_usd` | The workspace's balance. |
| `reserved_usd` | Held for agent runs and enrichment that have not settled. |
| `available_usd` | What can be spent now: the balance, less what is reserved and any debt. |
| `debt_usd` | What the workspace owes. |
| `status` | The wallet's status. A `frozen` wallet spends nothing until SproutsData unfreezes it; a billed call then throws `WalletFrozenError`. |
| `has_paid` | Whether the workspace has ever added funds. |
| `rate_card` | The price list the workspace is billed on. |
| `stale` | The balance was read from a cache while the ledger was unreachable. |
| `wallets` | The three wallets the figures above add up: `global`, `free_platform`, `free_marketplace`, each with its `balance_usd`, `reserved_usd` and `available_usd`. |

`balance`, `reserved`, `available` and `debt` are the same figures in the
deprecated credits (one credit is one cent).

`wallets` breaks the totals down: `global` (funds added), `free_platform` and
`free_marketplace` (free allowances). Search, lookups, look-alikes, org charts,
relationships and agent runs spend the free platform allowance first, then
global funds; Tools runs and, since 28 Dec 2026, enrichment spend the free
marketplace allowance first, then global funds, never the free platform one.
`canAffordUsd(balance, usd)` compares a dollar amount with what the platform's
calls may spend (`free_platform` and `global`); `canAffordUsd(balance, usd,
'tools')` and `canAffordUsd(balance, usd, 'enrichment')` with what a Tools run
or enrichment may (`free_marketplace` and `global`). It compares exactly, and throws
`ClientValidationError` for an amount that is not a dollar string with at most
five decimal places. Funds are added in the dashboard, $10 at the least, and
have no fixed expiry.

A billed call the workspace cannot pay for throws `InsufficientFundsError`
(402) and charges nothing; `err.availableUsd` and `err.requiredUsd` say how far
short it is. Waiting does not help: the workspace needs funds.

Each billed answer also carries the balance after it, in `meta.balance_usd`
(`null` when the API could not say just then), so there is no need to call
`balance.retrieve()` after every call.

### Money helpers

| Helper | Does |
|---|---|
| `usdToMilli(usd)` | Reads a dollar string as a `bigint` of thousandths of a cent (`"0.00595"` is `595n`), exactly. |
| `milliToUsd(milli)` | Writes one back as the API does (`"0.00595"`, `"10.00"`). |
| `formatUsd(milli, mode)` | For display: `'price'` (the default) shows every digit (`"$0.00595"`); `'balance'` rounds down to the cent (`"$9.48"`). |

## What a call would cost

`balance.quote` prices a call from the live price list before you make it. It
holds nothing and charges nothing, and its arithmetic is the meter's own, so the
charge that follows matches the quote while the price list is unchanged.

```ts
const page = await client.balance.quote({ operation: 'search', rows: 25, start: 10 });
console.log(page.usd, page.basis); // the next 25 rows of a search, past the first 10

const run = await client.balance.quote({ operation: 'agent_run', effort: 'detailed' });
if (run.covered === false) console.warn(`An agent run at detailed effort costs $${String(run.usd)}; add funds first`);
```

| Field | Meaning |
|---|---|
| `operation` | `search` (a `fast` search), `search_auto` (an `auto` search, which is what a search without `mode` runs), `similar`, `relationships`, `institutions`, `lookup`, `org_chart`, `agent_run` or `enrichment`. |
| `rows` | Rows on the page (up to 100), values found for `lookup` (up to 1,000), or the records to enrich with `enrichment` and `fields` (up to 10,000). Default 10; flat operations and agent runs ignore it. |
| `start` | Rows of the same search already paid for (the next page's offset): only the rows beyond them are charged. |
| `effort` | Required for `agent_run`, and refused for any other operation. The earlier tier names are still accepted and sent as the new ones. |
| `marketplace` | `agent_run` only: quote a run started with `marketplace: true`. The answer adds `marketplace_budget_usd`, held on top of `usd`, and `covered` counts both. |
| `fields` | `enrichment` only: the fields asked of each record, each at its own price (a phone number costs more than an email). A quote over the $300 a request may hold is refused. |

The answer has `usd`, its `basis` (`page`, `records`, `call`, `run`,
`run_up_to` for an `auto` agent run, which holds that much and is charged at the
effort it chooses, or `values_up_to` for enrichment, which holds every value asked for
and is charged only for the values newly found), the `rate_card` it was priced from, and `available_usd` and
`covered` from a balance read moments ago; both are `null` when there was none.
`credits` and `available` are the deprecated credit figures.

## The ledger

`balance.transactions` is the ledger, newest first. Each row has a `kind`, a signed
`amount_usd` (negative for spend), `balance_after_usd`, and the `action` or `source` behind
it (`credits` and `balance_after` are the deprecated credit figures). A charge also names the call it is for (`request_id`, the call's `meta.request_id`), the
API key that made it (`key_id`), and, when it settles an agent run, the run (`run_id`). An agent run's charge keeps the tier's earlier name in its action
(`dsp.agent.run.medium` for a `standard` run).

What the workspace spent is two kinds of row: `charge`, billed as a call answers, and
`hold_capture`, what an agent run or an enrichment lookup or job cost when it settled
(they hold funds first). A `refund` returns one of them in full. Count all three when
you reconcile spend. Funds also come in as `topup` (added) and `grant` (sign-up,
referral); the ledger can also hold `adjustment`, `expiry`, `clawback` and
`clawback_reversal` rows.

```ts
import { milliToUsd, usdToMilli } from 'sproutsdata';

const page = await client.balance.transactions({ limit: 20 });
for (const row of page.results) console.log(row.created_at, row.kind, row.amount_usd, row.balance_after_usd, row.action ?? row.source);

// Every row, page after page, added exactly
let spent = 0n;
for await (const row of client.balance.iterTransactions({ maxResults: 500 })) {
  if ((row.kind === 'charge' || row.kind === 'hold_capture' || row.kind === 'refund') && row.amount_usd !== null) spent -= usdToMilli(row.amount_usd);
}
console.log(milliToUsd(spent));
```

## What the workspace has done

`history.list` is one page of calls, newest first; `history.iterList` walks
them all. Both are free.

```ts
for await (const call of client.history.iterList({ action_type: 'dsp.search.fast', from: new Date('2026-11-01'), maxResults: 200 })) {
  console.log(call.id, call.occurred_at, call.query, call.status, call.charged_usd, call.latency_ms);
}
```

- `action_type` takes one action. The SDK refuses a list, since the server
  would keep only the last one: list the history once per action.
- `from` and `to` take a `Date` or an ISO 8601 string.
- `limit` is 1 to 100 rows a page. A page holds `results` and `next_cursor`.
- `charged_usd` is a dollar string (`"0.005"`), or `null` when the call
  was not metered (`credits_charged` is the deprecated credit figure). `latency_ms` may be `null`.
- `status` is `pending`, `ok` or `failed`; `error_code` says why a call failed,
  in the same codes the errors carry, and `error_reason` in one short sentence
  safe to show (either may be absent).

History rows are written in background batches after each answer, so a call
made a moment ago may not be listed yet.

## One call, in full

```ts
const page = await client.history.list({ limit: 1 });
const latest = page.results[0];
if (latest !== undefined) {
  const detail = await client.history.retrieve(latest.id);
  console.log(detail.request); // the request as it was sent, or null
  console.log(detail.snapshot_state); // 'present', 'absent' or 'continuation'
  console.log(detail.snapshot); // the answer as it was served, when one was kept
}
```

A row's `id` is a digit string (a Tools run's row has its `run_...` id), which
`retrieve` takes as it is. An unknown id
throws `NotFoundError` (`history.not_found`).

`snapshot_state` is `present` when the answer was kept, `absent` when it was
not, and `continuation` for a later page of a search, whose snapshot is its
session's first page.

## Daily totals

```ts
const metrics = await client.history.metrics({ from: new Date('2026-11-01') });
console.log(metrics.total_requests, metrics.total_ok, metrics.total_failed, metrics.total_pending, metrics.total_usd);
for (const bucket of metrics.buckets) console.log(bucket.day, bucket.action_type, bucket.requests, bucket.usd);
```

`metrics` gives daily totals by action: requests, outcomes and spend. `total_usd`
and each bucket's `usd` are dollar strings (`total_credits` and `credits` are the
deprecated credit figures); add them with `usdToMilli`.
