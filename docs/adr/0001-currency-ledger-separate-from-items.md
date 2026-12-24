# Currency ledger is separate from item records

女神石 used to be `inventory` rows with `itemId = 999`, sharing a table with 物品 and deriving the 餘額
from `SUM(itemAmount)`. We decided the currency gets its own 帳本: an append-only 分錄 table in passbook
style (each entry stores the resulting 餘額) plus one authoritative 餘額 row per player, written only by
the 帳本 module. Currency needs guarantees that item records do not — a locked check before every
deduction, a named 種類 on every movement, and entries that are never edited — and sharing the table
left those to each of 36 call sites.

## Considered Options

- **Keep `inventory`, add a module in front of it**: no migration, but currency and 物品 stay entangled
  (`itemId <> 999` filters everywhere) and the lock stays a range lock over all of a player's rows.
- **Add a kind column to `inventory`**: fixes classification only.

## Consequences

- 餘額 must always equal the sum of a player's 分錄; a reconciliation check is needed.
- The storage swap is done with bot and worker stopped, after all callers already go through the 帳本 module.
