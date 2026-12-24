"use strict";

/**
 * Until the 帳本 has its own table (docs/plans/stone-ledger.md, step 2), 女神石 分錄 share the
 * `inventory` table with 物品 under this item id.
 *
 * Item-side code may import this ONLY to keep currency rows out of item queries or to refuse the
 * id as an item. Reading or changing a 餘額 goes through service/StoneLedger.js — the lint rule
 * in eslint.config.js enforces that.
 */
module.exports = 999;
