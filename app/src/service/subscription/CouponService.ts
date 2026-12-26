import moment from "moment";
import * as CouponCode from "../../model/subscription/CouponCode";
import type { CouponRow, NewCouponRow } from "../../model/subscription/CouponCode";
import * as CouponUsedHistory from "../../model/subscription/CouponUsedHistory";
import { transaction, type Id, type Transaction } from "../../model/queryBuilder";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import { validateCouponAdd, type CouponAttributes } from "./couponSchema";
import * as StoneLedgerService from "../stone/StoneLedgerService";

export type CouponErrorCode =
  | "COUPON_INVALID"
  | "COUPON_DUPLICATED"
  | "COUPON_NOT_FOUND"
  | "COUPON_CODE_LOCKED"
  | "COUPON_HAS_REDEMPTIONS";

/** What an admin sends. Every field is validated here, not assumed. */
export type CouponInput = Readonly<Partial<Record<keyof CouponAttributes, unknown>>>;

export interface CouponReward {
  type: "god_stone";
  value?: unknown;
}

export type RedeemResult =
  | {
      status: "redeemed";
      reward: CouponReward;
      unlocked: AchievementEngineService.EvaluationResult["unlocked"];
    }
  | { status: "not_found" | "not_yet_available" | "expired" | "already_used" };

export type CouponDetail = CouponRow & {
  redeemedCount: number;
  redemptions: CouponUsedHistory.Redemption[];
  dailyRedemptions: { date: string; count: number }[];
};

function fail(
  code: CouponErrorCode,
  extra: { errors?: unknown } = {}
): Error & { code: CouponErrorCode } {
  return Object.assign(new Error(code), { code }, extra);
}

function validated({ code, startAt, endAt, reward }: CouponInput): CouponAttributes {
  const attributes: unknown = { code, startAt, endAt, reward };
  if (!validateCouponAdd(attributes)) {
    throw fail("COUPON_INVALID", { errors: validateCouponAdd.errors });
  }
  if (moment(attributes.endAt).isSameOrBefore(moment(attributes.startAt))) {
    throw fail("COUPON_INVALID");
  }
  return attributes;
}

function toRow({ code, startAt, endAt, reward }: CouponAttributes): NewCouponRow {
  return {
    code,
    start_at: moment(startAt).toDate(),
    end_at: moment(endAt).toDate(),
    reward: JSON.stringify({ type: "god_stone", value: reward }),
  };
}

function parseReward(coupon: CouponRow): unknown {
  return typeof coupon.reward === "string" ? JSON.parse(coupon.reward) : coupon.reward;
}

function isStoneReward(reward: unknown): reward is CouponReward {
  return (
    typeof reward === "object" && reward !== null && "type" in reward && reward.type === "god_stone"
  );
}

async function giveReward(
  userId: string,
  coupon: CouponRow,
  reward: unknown,
  trx: Transaction
): Promise<CouponReward> {
  if (!isStoneReward(reward)) {
    throw new Error(`[CouponService.redeem] Unknown reward type: ${JSON.stringify(reward)}`);
  }
  const amount = parseInt(String(reward.value), 10);
  // A coupon worth nothing is still redeemed, it just leaves no 分錄.
  if (amount !== 0) {
    await StoneLedgerService.grant({ userId, amount, kind: "coupon", ref: coupon.code, trx });
  }
  return reward;
}

/**
 * A player redeems a coupon code. The reward and the "used" record are written together, so a
 * player can never be rewarded twice for one coupon or marked as used without the reward.
 */
export async function redeem({
  userId,
  code,
  now = new Date(),
}: {
  userId: string;
  code: string;
  now?: Date;
}): Promise<RedeemResult> {
  const coupon = await CouponCode.findByCode(code);
  if (!coupon) return { status: "not_found" };
  if (moment(now).isBefore(moment(coupon.start_at))) return { status: "not_yet_available" };
  if (moment(now).isAfter(moment(coupon.end_at))) return { status: "expired" };

  const couponReward = parseReward(coupon);
  const reward = await transaction(async trx => {
    // Locking the coupon row queues concurrent redemptions of the same code, so the
    // "already used" check below always sees the other request's committed record.
    await CouponCode.lock(coupon.id, trx);
    if (await CouponUsedHistory.hasUsed(coupon.id, userId, trx)) return null;

    await CouponUsedHistory.record(coupon.id, userId, trx);
    return await giveReward(userId, coupon, couponReward, trx);
  });
  if (!reward) return { status: "already_used" };

  const { unlocked } = await AchievementEngineService.evaluate(userId, "coupon_redeem", {}).catch(
    () => ({
      unlocked: [],
    })
  );
  return { status: "redeemed", reward, unlocked };
}

/** @returns the new coupon's id */
export async function create(payload: CouponInput): Promise<number> {
  const attributes = validated(payload);
  if (await CouponCode.findByCode(attributes.code)) throw fail("COUPON_DUPLICATED");
  return await CouponCode.create(toRow(attributes));
}

export async function list(): Promise<(CouponRow & { redeemedCount: number })[]> {
  const coupons = await CouponCode.all();
  const counts = await CouponUsedHistory.countGroupedByCoupon();
  const countMap = new Map(counts.map(row => [row.coupon_code_id, Number(row.count)]));
  return coupons.map(coupon => ({ ...coupon, redeemedCount: countMap.get(coupon.id) ?? 0 }));
}

export async function find(id: Id): Promise<CouponDetail | null> {
  const coupon = await CouponCode.find(id);
  if (!coupon) return null;
  const [redeemedCount, redemptions, daily] = await Promise.all([
    CouponUsedHistory.countByCoupon(id),
    CouponUsedHistory.recentByCoupon(id, 100),
    CouponUsedHistory.dailyByCoupon(id),
  ]);
  return {
    ...coupon,
    redeemedCount,
    redemptions,
    dailyRedemptions: daily.map(({ date, count }) => ({ date, count: Number(count) })),
  };
}

export async function update(id: Id, payload: CouponInput): Promise<void> {
  const coupon = await CouponCode.find(id);
  if (!coupon) throw fail("COUPON_NOT_FOUND");
  const attributes = validated(payload);
  if (attributes.code !== coupon.code) {
    if ((await CouponUsedHistory.countByCoupon(id)) > 0) throw fail("COUPON_CODE_LOCKED");
    if (await CouponCode.findByCode(attributes.code)) throw fail("COUPON_DUPLICATED");
  }
  await CouponCode.update(id, toRow(attributes));
}

export async function destroy(id: Id): Promise<void> {
  const coupon = await CouponCode.find(id);
  if (!coupon) throw fail("COUPON_NOT_FOUND");
  if ((await CouponUsedHistory.countByCoupon(id)) > 0) throw fail("COUPON_HAS_REDEMPTIONS");
  await CouponCode.delete(id);
}
