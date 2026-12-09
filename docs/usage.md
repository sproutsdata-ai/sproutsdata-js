# Credits and usage history

Two free resources, both needing a key with `dsp.usage.read`:

- **`client.credits`**: the workspace's balance, the ledger of every charge and
  grant behind it, and what a call would cost.
- **`client.history`**: the workspace's individual calls, with what was asked,
  what it cost and how long it took, and daily totals.

## The balance

```ts
import { canAfford } from 'sproutsdata';

const credits = await client.credits.retrieve();
console.log(credits.balance, credits.reserved, credits.available, credits.debt);
console.log(credits.status, credits.has_paid, credits.rate_card, credits.stale);

if (!canAfford(credits, 50)) console.warn('Fewer than 50 credits available');
```

| Field | Meaning |
|---|---|
| `balance` | The workspace's credits. |
| `reserved` | Credits held for agent runs that have not settled. |
| `available` | What can be spent now: the balance, less what is reserved and any debt. |
| `debt` | Credits owed. |
| `status` | The wallet's status. A `frozen` wallet spends nothing until SproutsData unfreezes it; a billed call then throws `WalletFrozenError`. |
| `has_paid` | Whether the workspace has paid for credits. |
| `rate_card` | The price list the workspace is billed on. |
| `stale` | The balance was read from a cache while the ledger was unreachable. |
| `wallets` | The three wallets the figures above add up: `global`, `free_platform`, `free_marketplace`, each with its `balance`, `reserved` and `available`. |

`wallets` breaks the totals down: `global` (bought credits), `free_platform` and
`free_marketplace`. Search, lookups, look-alikes, enrichment, org charts,
relationships and agent runs spend free platform credits first, then global
ones; Tools runs spend free marketplace credits first, then global ones.
`canAfford(credits, n)` compares `n` with what the platform's calls may spend
(`free_platform` and `global`); `canAfford(credits, n, 'tools')` with what a
Tools run may (`free_marketplace` and `global`). Credits do not come in lots and
have no fixed expiry.

A billed call the workspace cannot pay for throws `InsufficientCreditsError`
(402) and charges nothing; `err.availableCredits` and `err.requiredCredits` say
how far short it is. Waiting does not help: the workspace needs credits.

Each billed answer also carries the balance after it, in `meta.credits_balance`
(`null` when the API could not say just then), so there is no need to call
`credits.retrieve()` after every call.

## What a call would cost

`credits.quote` prices a call from the live price list before you make it. It
holds nothing and charges nothing, and its arithmetic is the meter's own, so the
charge that follows matches the quote while the price list is unchanged.

```ts
const page = await client.credits.quote({ operation: 'search', rows: 25, start: 10 });
console.log(page.credits, page.basis); // the next 25 rows of a search, past the first 10

const run = await client.credits.quote({ operation: 'agent_run', effort: 'detailed' });
if (run.covered === false) console.warn(`An agent run at detailed effort costs ${String(run.credits)}; top up first`);
```

| Field | Meaning |
|---|---|
| `operation` | `search` (a `fast` search), `search_auto` (an `auto` search, which is what a search without `mode` runs), `similar`, `relationships`, `institutions`, `lookup`, `org_chart`, `agent_run` or `enrichment`. |
| `rows` | Rows on the page (up to 100), values found for `lookup` (up to 1,000), or the records to enrich with `enrichment` and `fields` (up to 10,000). Default 10; flat operations and agent runs ignore it. |
| `start` | Rows of the same search already paid for (the next page's offset): only the rows beyond them are charged. |
| `effort` | Required for `agent_run`, and refused for any other operation. The earlier tier names are still accepted and sent as the new ones. |
| `fields` | `enrichment` only: the fields asked of each record, each at its own price (a phone number costs more than an email). A quote over the 30,000 credits a request may hold is refused. |

The answer has `credits`, its `basis` (`page`, `records`, `call`, `run`,
`run_up_to` for an `auto` agent run, which holds that much and is charged at the
effort it chooses, or `values_up_to` for enrichment, which holds every value asked for
and is charged only for the values newly found), the `rate_card` it was priced from, and `available` and
`covered` from a balance read moments ago; both are `null` when there was none.

## The ledger

`credits.transactions` is the ledger, newest first. Each row has a `kind`, signed
`credits` (negative for spend), `balance_after`, and the `action` or `source` behind
it. A charge also names the call it is for (`request_id`, the call's `meta.request_id`), the
API key that made it (`key_id`), and, when it settles an agent run, the run (`run_id`). An agent run's charge keeps the tier's earlier name in its action
(`dsp.agent.run.medium` for a `standard` run).

What the workspace spent is two kinds of row: `charge`, billed as a call answers, and
`hold_capture`, what an agent run or an enrichment lookup or job cost when it settled
(they hold credits first). A `refund` returns one of them in full. Count all three when
you reconcile spend. Credits also come in as `topup` (bought) and `grant` (sign-up,
referral); the ledger can also hold `adjustment`, `expiry`, `clawback` and
`clawback_reversal` rows.

```ts
const page = await client.credits.transactions({ limit: 20 });
for (const row of page.results) console.log(row.created_at, row.kind, row.credits, row.balance_after, row.action ?? row.source);

// Every row, page after page
let spent = 0;
for await (const row of client.credits.iterTransactions({ maxResults: 500 })) {
  if (row.kind === 'charge' || row.kind === 'hold_capture' || row.kind === 'refund') spent -= row.credits;
}
```

## What the workspace has done

`history.list` is one page of calls, newest first; `history.iterList` walks
them all. Both are free.

```ts
for await (const call of client.history.iterList({ action_type: 'dsp.search.fast', from: new Date('2026-11-01'), maxResults: 200 })) {
  console.log(call.id, call.occurred_at, call.query, call.status, call.credits_charged, call.latency_ms);
}
```

- `action_type` takes one action. The SDK refuses a list, since the server
  would keep only the last one: list the history once per action.
- `from` and `to` take a `Date` or an ISO 8601 string.
- `limit` is 1 to 100 rows a page. A page holds `results` and `next_cursor`.
- `credits_charged` is a decimal string (`"0.500"`), or `null` when the call
  was not metered. `latency_ms` may be `null`.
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
console.log(metrics.total_requests, metrics.total_ok, metrics.total_failed, metrics.total_pending, metrics.total_credits);
for (const bucket of metrics.buckets) console.log(bucket.day, bucket.action_type, bucket.requests, bucket.credits);
```

`metrics` gives daily totals by action: requests, outcomes and credits. Credits
are decimal strings; parse them with a decimal library if you add many of them.
