# Stone ledger and gameplay actions — design

Outcome of the 2026-12-24 backend architecture review. Vocabulary: `GLOSSARY.md`. Decision record:
`docs/adr/0001-currency-ledger-separate-from-items.md`.

**Status**: step 1, the three gameplay actions and the daily draw admission are implemented (see
"As built (step 1)"). Step 2 is implemented on branch `feat/stone-ledger-tables` (see "As built
(step 2)" at the end).

## Why

女神石 lives in `inventory` rows with `itemId = 999`, mixed with 物品. The `Inventory` model's stone
helpers are one-line inserts, so every caller has to remember to lock, check, debit, set a note and
pass the transaction. At review time:

- 36 grant/deduct call sites in 18 files; 13 bypass the helpers and insert into `inventory` directly.
- 8 separate implementations of "read the 餘額".
- 7 debit paths check the 餘額 without a lock (race bet, daily gacha, rank-up x2, weather protection,
  private market, ATM transfer). Read from the code as able to overspend under concurrency; not reproduced.
- `TodayService` classifies income by `note` string prefix, so the free-text note is a hidden contract.

## The 帳本 module

One module owns every 女神石 movement.

- **Scope**: 女神石 only. No currency column. 物品 stay in `inventory`.
- **Storage**: two new tables. 分錄 are append-only, passbook style: amount, 種類, optional reference id,
  and the 餘額 after the entry. A second table holds one authoritative 餘額 row per player, updated in the
  same transaction as the 分錄.
- **Actions**: grant, deduct, transfer between two players, read 餘額.
- **Deduct and transfer always lock the 餘額 row and check it**; insufficient 餘額 raises a domain error.
  There is no unchecked deduction. The 帳本 joins the caller's transaction when given one and opens its
  own otherwise.
- **No held amounts**: stakes and buy-order reserves stay as a deduction 分錄 followed later by a grant 分錄.
- **種類 is structured**: callers pass a kind and an optional reference id and never build note strings.
- **Idempotent grants**: the same 種類 with the same reference id is granted once.
- **Tests** go through the 帳本 interface against the real test database. Per-caller lock tests are deleted.

## Rollout

### Step 1 — converge callers, no schema change

Build the 帳本 module on top of the existing `inventory` rows; it produces the same note strings as
today so `TodayService` output does not change. Move call sites in this order, one domain per PR:

1. Unlocked deductions: race bet, daily gacha, rank-up, weather protection, private market, ATM transfer.
2. Grant-only paths: daily quest, sign-in, achievement reward, coupon, daily ration.
3. Already-safe flows: janken, public market, stone shop.

Finish with a lint rule that forbids writing 女神石 data outside the 帳本 module, and move the
`TodayService` income classification behind the 帳本.

### Step 2 — swap storage, with downtime

Stop bot and worker. Run one migration: copy every `itemId = 999` row into 分錄 (original note and
timestamp kept, 種類 mapped from the note where possible and marked legacy otherwise, 餘額-after computed
as a running sum per player) and build the 餘額 rows. Reconcile each player's 餘額 against the old
`SUM(itemAmount)`. Start the new version.

Deleting the old `itemId = 999` rows is a separate, later step and needs the owner's confirmation —
it is not reversible. `bin/ShapeInventory.js` becomes obsolete.

## Gameplay actions out of chat controllers

Depends on step 1.

- **Scope**: character rank-up, coupon redemption, race bet. Month-card redemption is left alone for now.
- **Placement**: inside the existing domain modules (`CouponService`, `RaceService`, a rank-up action
  for characters). No new directory or tier.
- **Shape**: an action returns result data or raises a domain error. It never touches the bot `context`,
  builds Flex, or reads i18n. The LINE controller and the HTTP router are its two adapters.
- **Achievements** are evaluated inside the action; the result carries what was unlocked.
- **Tests** use the real test database, following `WorldBossBattleService`'s tests; only LINE is replaced.

Known defects this removes:

- `controller/princess/character.js`: both rank-up handlers log a failed transaction and still reply success.
- `CouponController`: the reward is granted and the used-history row written outside one transaction.
- Race bet: the chat entry point evaluates `race_bet_placed` achievements, the HTTP one does not.

## Daily draw admission

- Whether a player may make a daily draw (quota, payment, pool) is decided by the draw action itself.
- The database is the quota authority: the action locks the player, counts today's draws and records the
  new one in one transaction. Redis only remembers "quota used up" to skip work; it never grants a draw.
- The non-production bypass of the daily quota is removed.
- Auto-gacha keeps its own rule in the cron: when a paid mode cannot be afforded, draw in normal mode.

## As built (step 1)

Where the implementation differs from, or adds to, the design above:

- The 帳本 is `app/src/service/StoneLedger.js`. Besides grant / deduct / transfer / read 餘額 it has a
  locked read (for flows that must check several players before deciding, e.g. janken auto bet),
  leaderboard reads, and the income-by-source breakdown that used to live in `TodayService`.
- 分錄 are still `inventory` rows, so **idempotent grants are not enforced yet** — they need the step 2
  table. Passing the same 種類 and reference twice grants twice, as before.
- Two 種類 store a note that did not exist before: private trades (`private_market:buy|sell:<id>`,
  previously no note) and coupons (`coupon:<code>`). Both fall under "其他" in the income breakdown.
- A zero amount is not a 分錄: free trades, zero-fee remainders and free shop items skip the 帳本.
- `app/src/service/stoneItemId.js` holds the shared item id for item queries that must leave currency
  rows out. The lint rule (`app/eslint.config.js`) rejects selecting or writing those rows elsewhere.
- `bin/ShapeInventory.js` is untouched and exempt from the lint rule. It collapses a player's 分錄 into
  one row, which erases the passbook history — do not run it; it goes away with step 2.
- Callers were moved in one branch rather than one domain per PR.

## As built (step 2)

- **Tables** (`app/migrations/20261224210758_create_stone_ledger_tables.js`):
  `stone_ledger_entry` — 分錄: signed `amount`, `balance_after`, `kind`, optional `ref`, `created_at`;
  `stone_balance` — one 餘額 row per player. The 餘額 row is the lock every write takes, so a
  player's 分錄 are strictly ordered and each carries the right 餘額-after.
- **The migration copies the history**: every `itemId = 999` row becomes a 分錄 in `ID` order with
  its amount, note and timestamp; the 種類 (and ref) is read back from the note, and anything it
  does not recognise (no note, retired features, one-off backfills) is filed under 種類 `legacy`
  with the note kept. It then compares every player's new 餘額 with the old `SUM(itemAmount)`
  and drops the new tables again if anything differs. The old rows are left where they are, and
  nothing reads or writes them any more.
- **Stored notes are gone for new 分錄**: the 種類 and ref are columns. The income breakdown
  classifies by 種類; `note` is only filled on rows copied from `inventory`.
- **Idempotent grants** are per 種類, not global: the ref of `daily_ration` is the card (paid every
  day) and a deleted coupon's code can be issued again, so "same 種類 + ref" does not always mean
  "same event". The once-only 種類 are `worldboss_season_reward`, `public_market_sell` and the
  three buy-order grants (`…_payout`, `…_refund_cancel`, `…_refund_buyer_owned`). A repeat writes
  nothing and `grant` answers `{ granted: false }`; it is enforced under the 餘額 lock and backed
  by a unique index on (player, 種類, `grant_key`). Once-only grants already in the history keep
  blocking after the switch.
- **Reconciliation**: `node bin/ReconcileStoneLedger.js` checks that every 餘額 row equals the sum of
  the player's 分錄 and that every 餘額-after is the running sum. `--legacy` also compares each
  player with the old `inventory` rows; that only holds until the first 分錄 written after the
  migration, so it is a cutover check, run with the bot and the worker stopped.
- **Lint**: the 帳本 tables may only be named in `StoneLedger.js` and the reconciliation script; the
  `itemId = 999` rule now has no exemption.
- `bin/ShapeInventory.js` is deleted.
- **Not done**: deleting the old `itemId = 999` rows. It needs the owner's confirmation, and it
  makes `--legacy` and the migration's `down` meaningless.
- **Lock order**: a grant now holds the player's 餘額 lock until its transaction ends (it used to
  be a plain insert). A transaction that touches several players takes them in
  `StoneLedger.inLockOrder` — race settlement, world boss season settlement, the janken
  season-end payout and a public market purchase do — or two such transactions can deadlock.
  The janken season end resets the ratings before it pays, the same order a match takes them in.
- **Settlements can be run again**: order does not rule a deadlock out, so the flows that must
  not lose a payment are retried. `RaceAdvance` now also settles races that finished in the last
  24 hours and still hold an unsettled bet (it used to try once, right after the final round);
  the world boss season stays `active` until its settlement commits.
- **Cutover** (production, 2026-12-25). The host's `stack-deploy` timer and path unit run
  `docker compose up -d` every five minutes and on every CI webhook, which would restart a
  stopped bot and run the migration with no pause, so they come first:
  1. Stop `stack-deploy.timer` and `stack-deploy.path`. Only then merge.
  2. Back up `Princess` with mysqldump and check the file reads back.
  3. Stop bot and worker; take a second dump, which is the exact pre-migration state.
  4. Pull the new image and run the migration (`redive-migrate`) alone.
  5. Run `ReconcileStoneLedger.js --legacy`. Only `RECONCILED` lets the new version start;
     otherwise restore the dump and start the old version. A migration that was killed half
     way can simply be run again: it clears what the killed run left, and refuses only when
     the tables hold a 分錄 the new version wrote.
  6. Start the stack, check it, start the timer and the path unit again.

  A 分錄 written by an old bot after the copy would be lost without any error, and only
  `--legacy` would show it — hence the order above.
- **Point of no return**: the first 分錄 written by the new version. From then on the old
  `inventory` rows are stale, so reverting the code would hand players their pre-cutover 餘額.
  After that point problems are fixed forward.
- `bin/rollback-prestige-system.js` still deletes `inventory` rows by note; after the switch that
  no longer takes 女神石 back, so it must not be relied on for that.
