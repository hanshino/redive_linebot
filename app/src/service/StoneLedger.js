"use strict";

/**
 * 女神石帳本 (Ledger) — the only module allowed to change how many 女神石 a player holds.
 * Vocabulary: GLOSSARY.md. Design: docs/plans/stone-ledger.md.
 *
 * Interface:
 *   grant({ userId, amount, kind, ref, trx })     append a positive 分錄
 *   deduct({ userId, amount, kind, ref, trx })    lock the 餘額, check it, append a negative 分錄
 *   transfer({ fromUserId, toUserId, amount, trx })
 *   getBalance(userId)                            unlocked read, for display only
 *   lockBalance(userId, trx)                      locked read, for callers that must check several
 *                                                 players before deciding (janken auto bet)
 *   topBalances({ limit }) / rankOf(userId)       leaderboard reads
 *   incomeBySource(userId, { start, end })        what a player earned in a period, by source
 *
 * Rules a caller can rely on:
 *   - deduct/transfer never let the 餘額 go below zero; they throw InsufficientStoneError instead.
 *   - Every call joins `trx` when given one and opens its own transaction otherwise.
 *   - `amount` is a positive safe integer; `kind` is one of KINDS. Anything else throws.
 *
 * Storage (step 1 of the rollout): 分錄 are still `inventory` rows with itemId 999 and the
 * 種類 is serialised into the legacy `note` string, so existing rows and reports keep working.
 * Idempotent grants (same 種類 + ref granted once) need the dedicated table and arrive with step 2.
 */
const mysql = require("../util/mysql");
const i18n = require("../util/i18n");

const TABLE = "inventory";
const STONE_ITEM_ID = require("./stoneItemId");

const fixed = note => () => note;
const withRef = build => ref => {
  if (ref === undefined || ref === null || ref === "") {
    throw new Error("StoneLedger: this kind requires a ref");
  }
  return build(ref);
};

/**
 * 種類 → legacy note. The strings on the right are a storage detail: they match what each
 * feature wrote before the 帳本 existed, so old and new 分錄 classify the same way.
 */
const KINDS = {
  // gacha
  gacha_pickup_cost: () => i18n.__("message.gacha.pick_up_cost_note"),
  gacha_ensure_cost: () => i18n.__("message.gacha.ensure_cost_note"),
  gacha_europe_cost: () => i18n.__("message.gacha.europe_cost_note"),
  gacha_repeat_reward: () => i18n.__("message.gacha.repeat_reward_note"),
  // characters
  rank_up: fixed("rank up"),
  god_stone_shop_exchange: withRef(itemId => `god_stone_shop:exchange:${itemId}`),
  // race
  race_bet: fixed("race_bet"),
  race_refund: fixed("race_refund"),
  race_payout: fixed("race_payout"),
  // janken
  janken_bet_escrow: fixed("janken_bet_escrow"),
  janken_bet_escrow_rollback: fixed("janken_bet_escrow_rollback"),
  janken_bet_timeout_refund: fixed("janken_bet_timeout_refund"),
  janken_bounty_claim: fixed("janken_bounty_claim"),
  janken_auto_bet: fixed("janken_auto_bet"),
  janken_bet_refund: fixed("janken_bet_refund"),
  janken_bet_win: fixed("janken_bet_win"),
  janken_daily_rank_reward: fixed("janken_daily_rank_reward"),
  janken_season_end_reward: fixed("janken_season_end_reward"),
  // public market
  public_market_buy_order_reserve: withRef(id => `public_market:buy_order:reserve:${id}`),
  public_market_buy_order_refund_cancel: withRef(
    id => `public_market:buy_order:refund:cancel:${id}`
  ),
  public_market_buy_order_refund_buyer_owned: withRef(
    id => `public_market:buy_order:refund:buyer_owned:${id}`
  ),
  public_market_buy_order_payout: withRef(id => `public_market:buy_order:payout:${id}`),
  public_market_buy: withRef(id => `public_market:buy:${id}`),
  public_market_sell: withRef(id => `public_market:sell:${id}`),
  // private market / transfers between players
  private_market_buy: withRef(id => `private_market:buy:${id}`),
  private_market_sell: withRef(id => `private_market:sell:${id}`),
  atm_transfer: fixed("atm"),
  // rewards
  daily_quest: fixed("daily_quest"),
  daily_quest_weekly: fixed("daily_quest_weekly"),
  achievement_reward: fixed("成就獎勵"),
  coupon: withRef(code => `coupon:${code}`),
  worldboss_season_reward: withRef(seasonId => `worldboss_season_${seasonId}`),
  alchemy_mist: fixed("alchemy_mist"),
  // subscription
  daily_ration: withRef(cardKey => `${cardKey} daily ration`),
  buy_month_card: fixed("buy_month_card"),
  // chat weather / sign-in
  weather_protection: withRef(weatherKey => `weather_protection:${weatherKey}`),
  signin_makeup: withRef(date => `signin_makeup:${date}`),
};

class InsufficientStoneError extends Error {
  constructor({ userId, balance, amount }) {
    super("INSUFFICIENT_STONE");
    this.name = "InsufficientStoneError";
    this.code = "INSUFFICIENT_STONE";
    this.userId = userId;
    this.balance = balance;
    this.amount = amount;
  }
}

function noteFor(kind, ref) {
  const build = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
  if (!build) throw new Error(`StoneLedger: unknown kind "${kind}"`);
  return build(ref);
}

function assertAmount(amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(`StoneLedger: amount must be a positive integer, got ${amount}`);
  }
}

function assertUser(userId) {
  if (typeof userId !== "string" || userId === "") {
    throw new Error("StoneLedger: userId is required");
  }
}

function inTransaction(trx, work) {
  return trx ? work(trx) : mysql.transaction(work);
}

function toBalance(row) {
  const raw = row && row.amount;
  if (raw === null || raw === undefined) return 0;
  const value = Number(raw);
  // Fail closed: an unreadable 餘額 must never pass a `balance >= amount` check.
  if (!Number.isSafeInteger(value)) throw new Error("StoneLedger: unreadable balance");
  return value;
}

function append(trx, userId, signedAmount, note) {
  return trx(TABLE).insert({ userId, itemId: STONE_ITEM_ID, itemAmount: signedAmount, note });
}

/**
 * Unlocked read. Good for showing a number; never use it to decide whether a player can pay —
 * call deduct and handle InsufficientStoneError.
 * @param {String} userId
 * @returns {Promise<Number>}
 */
async function getBalance(userId) {
  assertUser(userId);
  const row = await mysql(TABLE)
    .sum({ amount: "itemAmount" })
    .where({ userId, itemId: STONE_ITEM_ID })
    .first();
  return toBalance(row);
}

/**
 * Locked read inside the caller's transaction: no other transaction can change this player's
 * 餘額 until `trx` ends. Lock several players in a stable order to avoid deadlocks.
 * @param {String} userId
 * @param {import("knex").Knex.Transaction} trx
 * @returns {Promise<Number>}
 */
async function lockBalance(userId, trx) {
  assertUser(userId);
  if (!trx) throw new Error("StoneLedger: lockBalance needs a transaction");
  const row = await trx(TABLE)
    .sum({ amount: "itemAmount" })
    .where({ userId, itemId: STONE_ITEM_ID })
    .forUpdate()
    .first();
  return toBalance(row);
}

/**
 * @param {Object} param0
 * @param {String} param0.userId
 * @param {Number} param0.amount positive integer
 * @param {String} param0.kind one of KINDS
 * @param {String|Number} [param0.ref] what this 分錄 is about (order id, date, ...)
 * @param {import("knex").Knex.Transaction} [param0.trx]
 * @returns {Promise<void>}
 */
async function grant({ userId, amount, kind, ref, trx }) {
  assertUser(userId);
  assertAmount(amount);
  const note = noteFor(kind, ref);
  await inTransaction(trx, t => append(t, userId, amount, note));
}

/**
 * @param {Object} param0 same shape as grant
 * @returns {Promise<{balanceBefore: Number, balanceAfter: Number}>}
 * @throws {InsufficientStoneError} when the 餘額 is lower than `amount`; nothing is written
 */
async function deduct({ userId, amount, kind, ref, trx }) {
  assertUser(userId);
  assertAmount(amount);
  const note = noteFor(kind, ref);
  return inTransaction(trx, async t => {
    const balance = await lockBalance(userId, t);
    if (balance < amount) throw new InsufficientStoneError({ userId, balance, amount });
    await append(t, userId, -amount, note);
    return { balanceBefore: balance, balanceAfter: balance - amount };
  });
}

/**
 * Moves 女神石 from one player to another as two 分錄 in one transaction.
 * @param {Object} param0
 * @param {String} param0.fromUserId
 * @param {String} param0.toUserId
 * @param {Number} param0.amount positive integer
 * @param {import("knex").Knex.Transaction} [param0.trx]
 * @returns {Promise<{balanceBefore: Number, balanceAfter: Number}>} the sender's 餘額
 * @throws {InsufficientStoneError}
 */
async function transfer({ fromUserId, toUserId, amount, trx }) {
  assertUser(fromUserId);
  assertUser(toUserId);
  assertAmount(amount);
  if (fromUserId === toUserId) throw new Error("StoneLedger: cannot transfer to the same player");
  const note = noteFor("atm_transfer");
  return inTransaction(trx, async t => {
    // Two opposite transfers between the same pair must take the locks in the same order.
    const balances = {};
    for (const userId of [fromUserId, toUserId].sort()) {
      balances[userId] = await lockBalance(userId, t);
    }
    const balance = balances[fromUserId];
    if (balance < amount) {
      throw new InsufficientStoneError({ userId: fromUserId, balance, amount });
    }
    await append(t, fromUserId, -amount, note);
    await append(t, toUserId, amount, note);
    return { balanceBefore: balance, balanceAfter: balance - amount };
  });
}

/**
 * The richest players, highest 餘額 first.
 * @param {{limit: Number, trx: ?import("knex").Knex.Transaction}} param0
 * @returns {Promise<Array<{userId: String, amount: (Number|String)}>>}
 */
function topBalances({ limit, trx }) {
  return (trx || mysql)(TABLE)
    .sum({ amount: "itemAmount" })
    .select("userId")
    .where({ itemId: STONE_ITEM_ID })
    .groupBy("userId")
    .orderBy("amount", "desc")
    .limit(limit);
}

/**
 * A player's place among everyone who has ever held 女神石 (ties share a rank).
 * @param {String} userId
 * @returns {Promise<{rank: Number, value: Number}|null>} null when the player has no 分錄
 */
async function rankOf(userId) {
  const rows = await mysql(TABLE)
    .sum({ amount: "itemAmount" })
    .where({ userId, itemId: STONE_ITEM_ID });
  const raw = rows[0] && rows[0].amount;
  if (raw === null || raw === undefined) return null;
  const value = Number(raw);
  const richer = mysql(TABLE)
    .select("userId")
    .where({ itemId: STONE_ITEM_ID })
    .groupBy("userId")
    .havingRaw("SUM(itemAmount) > ?", [value])
    .as("t");
  const ahead = await mysql.count({ n: "*" }).from(richer);
  return { rank: (Number(ahead[0] && ahead[0].n) || 0) + 1, value };
}

// The gacha repeat reward is stored through i18n, so both the text and the raw key appear.
const GACHA_REPEAT_NOTES = new Set(["重複角色女神石", "message.gacha.repeat_reward_note"]);

/**
 * Income sources, matched in order against the stored note. Betting sources (janken, race) are
 * netted: the stake is a negative 分錄 and the payout returns it, so only the signed sum is
 * profit. Every other source counts positive 分錄 only — spending there is not income.
 */
const INCOME_SOURCES = [
  { source: "quest", label: "每日任務", match: n => n.startsWith("daily_quest") },
  { source: "janken", label: "猜拳", match: n => n.startsWith("janken_"), net: true },
  { source: "race", label: "賽馬", match: n => n.startsWith("race_"), net: true },
  { source: "worldboss", label: "世界王", match: n => n.startsWith("worldboss_") },
  { source: "market", label: "交易", match: n => n.startsWith("public_market:") },
  { source: "achievement", label: "成就", match: n => n === "成就獎勵" },
  { source: "gacha", label: "轉蛋", match: n => GACHA_REPEAT_NOTES.has(n) },
  { source: "weather", label: "天氣", match: n => n === "alchemy_mist" },
  { source: "subscription", label: "訂閱", match: n => n.endsWith(" daily ration") },
];
const OTHER_SOURCE = { source: "other", label: "其他" };

// A refund (e.g. a cancelled buy order) gives back the player's own 女神石.
const isRefund = note => /refund|rollback/.test(note);

/**
 * @param {Array<{note: ?string, amount: number|string}>} rows signed amounts grouped by note
 * @returns {{total: number, bySource: Array<{source: string, label: string, amount: number}>}}
 */
function groupIncome(rows) {
  const buckets = new Map();
  for (const row of rows || []) {
    const note = String(row.note || "");
    const amount = Number(row.amount) || 0;
    const def = INCOME_SOURCES.find(s => s.match(note)) || OTHER_SOURCE;
    // Netted sources keep refunds and stakes: they cancel out inside the bucket.
    if (!def.net && (amount <= 0 || isRefund(note))) continue;
    const bucket = buckets.get(def.source) || { source: def.source, label: def.label, amount: 0 };
    bucket.amount += amount;
    buckets.set(def.source, bucket);
  }
  // A losing betting day nets negative: it is not income, so it drops out.
  const bySource = [...buckets.values()]
    .filter(b => b.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  return { total: bySource.reduce((sum, s) => sum + s.amount, 0), bySource };
}

/**
 * What a player earned between `start` (inclusive) and `end` (exclusive), by source.
 * @param {String} userId
 * @param {{start: Date, end: Date}} range
 * @returns {Promise<{total: number, bySource: Array<{source: string, label: string, amount: number}>}>}
 */
async function incomeBySource(userId, { start, end }) {
  const rows = await mysql(TABLE)
    .where({ userId, itemId: STONE_ITEM_ID })
    .where("createDTM", ">=", start)
    .where("createDTM", "<", end)
    .select("note")
    .sum({ amount: "itemAmount" })
    .groupBy("note");
  return groupIncome(rows);
}

module.exports = {
  grant,
  deduct,
  transfer,
  getBalance,
  lockBalance,
  topBalances,
  rankOf,
  incomeBySource,
  groupIncome,
  InsufficientStoneError,
  KINDS: Object.freeze(Object.keys(KINDS)),
};
