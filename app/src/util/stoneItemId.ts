/**
 * The `inventory` item id that stands for 女神石. The 帳本 has its own tables; the rows with this
 * id are the frozen pre-2026-12 history (docs/plans/stone-ledger.md).
 *
 * Item-side code may import this ONLY to keep currency rows out of item queries or to refuse the
 * id as an item. Reading or changing a 餘額 goes through src/service/stone/StoneLedger — the lint rule
 * in eslint.config.js enforces that.
 */
export const STONE_ITEM_ID = 999;
