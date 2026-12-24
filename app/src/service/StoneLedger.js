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
 *   inLockOrder(rows, userIdOf)                   the order to take several players in
 *   topBalances({ limit }) / rankOf(userId)       leaderboard reads
 *   incomeBySource(userId, { start, end })        what a player earned in a period, by source
 *
 * Rules a caller can rely on:
 *   - deduct/transfer never let the 餘額 go below zero; they throw InsufficientStoneError instead.
 *   - Every call joins `trx` when given one and opens its own transaction otherwise.
 *   - `amount` is a positive safe integer; `kind` is one of KINDS. Anything else throws.
 *   - A once-only 種類 (ONCE_PER_REF) reaches a player once per ref: granting it again writes
 *     nothing and answers `{ granted: false }`.
 *
 * A rule the caller must keep:
 *   - grant, deduct and lockBalance hold the player's 餘額 lock until the transaction ends. A
 *     transaction that touches several players takes them in `inLockOrder`, or two of them
 *     running at once can deadlock and one is rolled back. Take them before any other lock
 *     the transaction shares with a flow that pays afterwards.
 *   - Lock order does not make a deadlock impossible (a refused once-only repeat keeps index
 *     locks, a player's first 分錄 takes a gap lock), so a flow that must not lose a payment
 *     has to be safe to run again after a rollback.
 *
 * Storage: `stone_ledger_entry` holds the 分錄, append-only, each with the 餘額 after it;
 * `stone_balance` holds one 餘額 row per player, changed in the same transaction as the 分錄.
 * The player's 餘額 row is the lock every write takes, so a player's 分錄 are strictly ordered.
 * The `inventory` rows with itemId 999 are the pre-2026-12 history, copied into the 分錄 table
 * and no longer read or written.
 */
const mysql = require("../util/mysql");

const ENTRY = "stone_ledger_entry";
const BALANCE = "stone_balance";
const REF_MAX_LENGTH = 191;
// The unique index on (player, 種類, grant key); see the migration.
const GRANT_ONCE_INDEX = "uq_stone_entry_grant_once";

// What a 種類 needs from its caller: nothing, a ref, or a ref that it may be granted for once.
const PLAIN = Object.freeze({ ref: false, once: false });
const WITH_REF = Object.freeze({ ref: true, once: false });
/**
 * The ref names the one event this grant pays for (a season, an order), so a second grant with
 * the same ref to the same player is a repeat of the first, not a new payment.
 * migrations/20261224210758_create_stone_ledger_tables.js carries the same list for old 分錄.
 */
const ONCE_PER_REF = Object.freeze({ ref: true, once: true });

const KINDS = {
  // gacha
  gacha_pickup_cost: PLAIN,
  gacha_ensure_cost: PLAIN,
  gacha_europe_cost: PLAIN,
  gacha_repeat_reward: PLAIN,
  // characters
  rank_up: PLAIN,
  god_stone_shop_exchange: WITH_REF,
  // race
  race_bet: PLAIN,
  race_refund: PLAIN,
  race_payout: PLAIN,
  // janken
  janken_bet_escrow: PLAIN,
  janken_bet_escrow_rollback: PLAIN,
  janken_bet_timeout_refund: PLAIN,
  janken_bounty_claim: PLAIN,
  janken_auto_bet: PLAIN,
  janken_bet_refund: PLAIN,
  janken_bet_win: PLAIN,
  janken_daily_rank_reward: PLAIN,
  janken_season_end_reward: PLAIN,
  // public market (ref: the order id)
  public_market_buy_order_reserve: WITH_REF,
  public_market_buy_order_refund_cancel: ONCE_PER_REF,
  public_market_buy_order_refund_buyer_owned: ONCE_PER_REF,
  public_market_buy_order_payout: ONCE_PER_REF,
  public_market_buy: WITH_REF,
  public_market_sell: ONCE_PER_REF,
  // private market / transfers between players
  private_market_buy: WITH_REF,
  private_market_sell: WITH_REF,
  atm_transfer: PLAIN,
  // rewards
  daily_quest: PLAIN,
  daily_quest_weekly: PLAIN,
  achievement_reward: PLAIN,
  // A deleted coupon's code can be issued again, so the code does not name one event.
  coupon: WITH_REF,
  worldboss_season_reward: ONCE_PER_REF, // ref: the season id
  alchemy_mist: PLAIN,
  // subscription (ref: the card key — the same card pays every day)
  daily_ration: WITH_REF,
  buy_month_card: PLAIN,
  // chat weather / sign-in
  weather_protection: WITH_REF,
  signin_makeup: WITH_REF,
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

/** @returns {{def: {ref: boolean, once: boolean}, ref: ?string}} */
function describe(kind, ref) {
  const def = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
  if (!def) throw new Error(`StoneLedger: unknown kind "${kind}"`);
  const missing = ref === undefined || ref === null || ref === "";
  if (missing) {
    if (def.ref) throw new Error("StoneLedger: this kind requires a ref");
    return { def, ref: null };
  }
  const text = String(ref);
  if (text.length > REF_MAX_LENGTH) throw new Error("StoneLedger: ref is too long");
  return { def, ref: text };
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
  const raw = row && row.balance;
  if (raw === null || raw === undefined) return 0;
  const value = Number(raw);
  // Fail closed: an unreadable 餘額 must never pass a `balance >= amount` check.
  if (!Number.isSafeInteger(value)) throw new Error("StoneLedger: unreadable balance");
  return value;
}

/**
 * Locks the player's 餘額 row, creating it first, and returns the 餘額. For writes that add to
 * a 餘額: the row has to exist to be locked, and a player's first 分錄 creates it.
 */
async function lockOrOpenBalance(trx, userId) {
  await trx.raw(
    `INSERT INTO ${BALANCE} (user_id, balance) VALUES (?, 0)
     ON DUPLICATE KEY UPDATE user_id = user_id`,
    [userId]
  );
  return lockBalance(userId, trx);
}

/**
 * Appends one 分錄 and moves the 餘額 with it. The caller holds the player's 餘額 lock.
 * The 分錄 goes first: if it is refused, the 餘額 has not moved.
 */
async function append(trx, { userId, signedAmount, balance, kind, ref, grantKey = null }) {
  const balanceAfter = balance + signedAmount;
  await trx(ENTRY).insert({
    user_id: userId,
    amount: signedAmount,
    balance_after: balanceAfter,
    kind,
    ref,
    grant_key: grantKey,
  });
  await trx(BALANCE).where({ user_id: userId }).update({ balance: balanceAfter });
  return balanceAfter;
}

function isRepeatedGrant(error) {
  return (
    Boolean(error) &&
    error.code === "ER_DUP_ENTRY" &&
    String(error.sqlMessage || error.message).includes(GRANT_ONCE_INDEX)
  );
}

/**
 * The order in which a transaction takes several players' 餘額 locks (the one transfer uses).
 * @template T
 * @param {T[]} rows
 * @param {(row: T) => String} [userIdOf] defaults to `row.user_id`
 * @returns {T[]} a sorted copy; rows of the same player keep their relative order
 */
function inLockOrder(rows, userIdOf = row => row.user_id) {
  return [...rows].sort((a, b) => {
    const left = userIdOf(a);
    const right = userIdOf(b);
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
}

/**
 * Unlocked read. Good for showing a number; never use it to decide whether a player can pay —
 * call deduct and handle InsufficientStoneError.
 * @param {String} userId
 * @returns {Promise<Number>}
 */
async function getBalance(userId) {
  assertUser(userId);
  return toBalance(await mysql(BALANCE).where({ user_id: userId }).first("balance"));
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
  return toBalance(await trx(BALANCE).where({ user_id: userId }).forUpdate().first("balance"));
}

/**
 * @param {Object} param0
 * @param {String} param0.userId
 * @param {Number} param0.amount positive integer
 * @param {String} param0.kind one of KINDS
 * @param {String|Number} [param0.ref] what this 分錄 is about (order id, date, ...)
 * @param {import("knex").Knex.Transaction} [param0.trx]
 * @returns {Promise<{granted: Boolean, balanceAfter: Number}>} `granted` is false only when a
 *   once-only 種類 was already granted to this player for this ref; nothing is written then
 */
async function grant({ userId, amount, kind, ref, trx }) {
  assertUser(userId);
  assertAmount(amount);
  const entry = describe(kind, ref);
  return inTransaction(trx, async t => {
    const balance = await lockOrOpenBalance(t, userId);
    let grantKey = null;
    if (entry.def.once) {
      grantKey = entry.ref;
      // Under the 餘額 lock, so two identical grants cannot both miss each other.
      const already = await t(ENTRY)
        .where({ user_id: userId, kind, grant_key: grantKey })
        .first("id");
      if (already) return { granted: false, balanceAfter: balance };
    }
    try {
      const balanceAfter = await append(t, {
        userId,
        signedAmount: amount,
        balance,
        kind,
        ref: entry.ref,
        grantKey,
      });
      return { granted: true, balanceAfter };
    } catch (error) {
      // The check above reads the transaction's snapshot, which can predate a grant another
      // transaction has since committed. The unique index sees it; nothing was written.
      if (isRepeatedGrant(error)) return { granted: false, balanceAfter: balance };
      throw error;
    }
  });
}

/**
 * @param {Object} param0 same shape as grant
 * @returns {Promise<{balanceBefore: Number, balanceAfter: Number}>}
 * @throws {InsufficientStoneError} when the 餘額 is lower than `amount`; nothing is written
 */
async function deduct({ userId, amount, kind, ref, trx }) {
  assertUser(userId);
  assertAmount(amount);
  const entry = describe(kind, ref);
  return inTransaction(trx, async t => {
    const balance = await lockBalance(userId, t);
    if (balance < amount) throw new InsufficientStoneError({ userId, balance, amount });
    const balanceAfter = await append(t, {
      userId,
      signedAmount: -amount,
      balance,
      kind,
      ref: entry.ref,
    });
    return { balanceBefore: balance, balanceAfter };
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
  const kind = "atm_transfer";
  return inTransaction(trx, async t => {
    const balances = {};
    for (const userId of inLockOrder([fromUserId, toUserId], id => id)) {
      balances[userId] =
        userId === toUserId ? await lockOrOpenBalance(t, userId) : await lockBalance(userId, t);
    }
    const balance = balances[fromUserId];
    if (balance < amount) {
      throw new InsufficientStoneError({ userId: fromUserId, balance, amount });
    }
    const balanceAfter = await append(t, {
      userId: fromUserId,
      signedAmount: -amount,
      balance,
      kind,
      ref: null,
    });
    await append(t, {
      userId: toUserId,
      signedAmount: amount,
      balance: balances[toUserId],
      kind,
      ref: null,
    });
    return { balanceBefore: balance, balanceAfter };
  });
}

/**
 * The richest players, highest 餘額 first.
 * @param {{limit: Number, trx: ?import("knex").Knex.Transaction}} param0
 * @returns {Promise<Array<{userId: String, amount: (Number|String)}>>}
 */
function topBalances({ limit, trx }) {
  return (trx || mysql)(BALANCE)
    .select({ userId: "user_id", amount: "balance" })
    .orderBy("balance", "desc")
    .limit(limit);
}

/**
 * A player's place among everyone who has ever held 女神石 (ties share a rank).
 * @param {String} userId
 * @returns {Promise<{rank: Number, value: Number}|null>} null when the player has no 分錄
 */
async function rankOf(userId) {
  const row = await mysql(BALANCE).where({ user_id: userId }).first("balance");
  if (!row) return null;
  const value = Number(row.balance);
  const ahead = await mysql(BALANCE).where("balance", ">", value).count({ n: "*" });
  return { rank: (Number(ahead[0] && ahead[0].n) || 0) + 1, value };
}

/**
 * Income sources, matched in order against the 種類. Betting sources (janken, race) are
 * netted: the stake is a negative 分錄 and the payout returns it, so only the signed sum is
 * profit. Every other source counts positive 分錄 only — spending there is not income.
 */
const INCOME_SOURCES = [
  { source: "quest", label: "每日任務", match: k => k.startsWith("daily_quest") },
  { source: "janken", label: "猜拳", match: k => k.startsWith("janken_"), net: true },
  { source: "race", label: "賽馬", match: k => k.startsWith("race_"), net: true },
  { source: "worldboss", label: "世界王", match: k => k.startsWith("worldboss_") },
  { source: "market", label: "交易", match: k => k.startsWith("public_market_") },
  { source: "achievement", label: "成就", match: k => k === "achievement_reward" },
  { source: "gacha", label: "轉蛋", match: k => k === "gacha_repeat_reward" },
  { source: "weather", label: "天氣", match: k => k === "alchemy_mist" },
  { source: "subscription", label: "訂閱", match: k => k === "daily_ration" },
];
const OTHER_SOURCE = { source: "other", label: "其他" };

// A refund (e.g. a cancelled buy order) gives back the player's own 女神石.
const isRefund = kind => /refund|rollback/.test(kind);

/**
 * @param {Array<{kind: string, amount: number|string}>} rows signed amounts grouped by 種類
 * @returns {{total: number, bySource: Array<{source: string, label: string, amount: number}>}}
 */
function groupIncome(rows) {
  const buckets = new Map();
  for (const row of rows || []) {
    const kind = String(row.kind || "");
    const amount = Number(row.amount) || 0;
    const def = INCOME_SOURCES.find(s => s.match(kind)) || OTHER_SOURCE;
    // Netted sources keep refunds and stakes: they cancel out inside the bucket.
    if (!def.net && (amount <= 0 || isRefund(kind))) continue;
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
  const rows = await mysql(ENTRY)
    .where({ user_id: userId })
    .where("created_at", ">=", start)
    .where("created_at", "<", end)
    .select("kind")
    .sum({ amount: "amount" })
    .groupBy("kind");
  return groupIncome(rows);
}

module.exports = {
  grant,
  deduct,
  transfer,
  getBalance,
  lockBalance,
  inLockOrder,
  topBalances,
  rankOf,
  incomeBySource,
  groupIncome,
  InsufficientStoneError,
  KINDS: Object.freeze(Object.keys(KINDS)),
};
