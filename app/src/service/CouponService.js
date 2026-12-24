const ajv = require("../util/ajv");
const moment = require("moment");
const couponCode = require("../model/application/CouponCode");
const couponUsedHistory = require("../model/application/CouponUsedHistory");
const mysql = require("../util/mysql");
const StoneLedger = require("./StoneLedger");
const AchievementEngine = require("./AchievementEngine");

function fail(code, extra) {
  const err = new Error(code);
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

function assertValid({ code, startAt, endAt, reward }) {
  const validate = ajv.getSchema("couponAdd");
  if (!validate({ code, startAt, endAt, reward })) {
    throw fail("COUPON_INVALID", { errors: validate.errors });
  }
  if (moment(endAt).isSameOrBefore(moment(startAt))) {
    throw fail("COUPON_INVALID");
  }
}

function toRow({ code, startAt, endAt, reward }) {
  return {
    code,
    start_at: moment(startAt).toDate(),
    end_at: moment(endAt).toDate(),
    // ponytail: knex auto-stringifies objects on insert but NOT on update; store JSON text so both paths work
    reward: JSON.stringify({ type: "god_stone", value: reward }),
  };
}

function parseReward(coupon) {
  return typeof coupon.reward === "string" ? JSON.parse(coupon.reward) : coupon.reward;
}

async function giveReward({ userId, coupon, reward, trx }) {
  if (reward.type !== "god_stone") {
    throw new Error(`[CouponService.redeem] Unknown reward type: ${reward.type}`);
  }
  const amount = parseInt(reward.value, 10);
  // A coupon worth nothing is still redeemed, it just leaves no 分錄.
  if (amount === 0) return;
  await StoneLedger.grant({
    userId,
    amount,
    kind: "coupon",
    ref: coupon.code,
    trx,
  });
}

/**
 * A player redeems a coupon code. The reward and the "used" record are written together, so a
 * player can never be rewarded twice for one coupon or marked as used without the reward.
 * @param {Object} param0
 * @param {String} param0.userId
 * @param {String} param0.code
 * @param {Date} [param0.now]
 * @returns {Promise<{status: "redeemed"|"not_found"|"not_yet_available"|"expired"|"already_used",
 *   reward?: Object, unlocked?: Array}>}
 */
async function redeem({ userId, code, now = new Date() }) {
  const coupon = await couponCode.findByCode(code);
  if (!coupon) return { status: "not_found" };
  if (moment(now).isBefore(moment(coupon.start_at))) return { status: "not_yet_available" };
  if (moment(now).isAfter(moment(coupon.end_at))) return { status: "expired" };

  const reward = parseReward(coupon);
  const redeemed = await mysql.transaction(async trx => {
    // Locking the coupon row queues concurrent redemptions of the same code, so the
    // "already used" check below always sees the other request's committed record.
    await trx(couponCode.table).where({ id: coupon.id }).forUpdate().first("id");
    const used = await trx(couponUsedHistory.table)
      .where({ coupon_code_id: coupon.id, user_id: userId })
      .first("id");
    if (used) return false;

    await trx(couponUsedHistory.table).insert({ user_id: userId, coupon_code_id: coupon.id });
    await giveReward({ userId, coupon, reward, trx });
    return true;
  });
  if (!redeemed) return { status: "already_used" };

  const { unlocked } = await AchievementEngine.evaluate(userId, "coupon_redeem", {}).catch(() => ({
    unlocked: [],
  }));
  return { status: "redeemed", reward, unlocked: unlocked || [] };
}

async function create(payload) {
  assertValid(payload);
  if (await couponCode.findByCode(payload.code)) throw fail("COUPON_DUPLICATED");
  return couponCode.create(toRow(payload));
}

async function list() {
  const coupons = await couponCode.all({ order: [{ column: "created_at", direction: "desc" }] });
  const counts = await couponUsedHistory.countGroupedByCoupon();
  const countMap = new Map(counts.map(r => [r.coupon_code_id, Number(r.count)]));
  return coupons.map(c => ({ ...c, redeemedCount: countMap.get(c.id) || 0 }));
}

async function find(id) {
  const coupon = await couponCode.find(id);
  if (!coupon) return null;
  const [redeemedCount, redemptions, daily] = await Promise.all([
    couponUsedHistory.countByCoupon(id),
    couponUsedHistory.recentByCoupon(id, 100),
    couponUsedHistory.dailyByCoupon(id),
  ]);
  return {
    ...coupon,
    redeemedCount,
    redemptions,
    dailyRedemptions: daily.map(r => ({
      date: r.date,
      count: Number(r.count),
    })),
  };
}

async function update(id, payload) {
  const coupon = await couponCode.find(id);
  if (!coupon) throw fail("COUPON_NOT_FOUND");
  assertValid(payload);
  if (payload.code !== coupon.code) {
    if ((await couponUsedHistory.countByCoupon(id)) > 0) throw fail("COUPON_CODE_LOCKED");
    if (await couponCode.findByCode(payload.code)) throw fail("COUPON_DUPLICATED");
  }
  await couponCode.update(id, toRow(payload));
}

async function destroy(id) {
  const coupon = await couponCode.find(id);
  if (!coupon) throw fail("COUPON_NOT_FOUND");
  if ((await couponUsedHistory.countByCoupon(id)) > 0) throw fail("COUPON_HAS_REDEMPTIONS");
  await couponCode.delete(id);
}

module.exports = { create, list, find, update, destroy, redeem };
