/**
 * What a player does with subscription cards: buy month cards with 女神石 (they get serial
 * numbers), and redeem a serial number for a subscription.
 */
import moment, { type Moment } from "moment";
import * as SubscribeCard from "../../model/subscription/SubscribeCard";
import type { SubscribeCardRow } from "../../model/subscription/SubscribeCard";
import * as SubscribeCardCoupon from "../../model/subscription/SubscribeCardCoupon";
import type { NewSubscribeCardCoupon } from "../../model/subscription/SubscribeCardCoupon";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import type { SubscribeUserRow } from "../../model/subscription/SubscribeUser";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import * as UserModel from "../../model/user/User";
import { transaction, type Transaction } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import * as SubscribeCardCouponService from "./SubscribeCardCouponService";
import * as SubscriptionService from "./SubscriptionService";

export type ExchangeErrorCode =
  "USER_NOT_FOUND" | "NOT_ENOUGH_MONEY" | "SERIAL_NOT_FOUND" | "SERIAL_USED" | "CARD_NOT_FOUND";

/** What the player holds after redeeming. */
type HeldSubscription = Pick<
  SubscribeUserRow,
  "user_id" | "subscribe_card_key" | "start_at" | "end_at"
>;

/** 期中升級折算的結果，天數已格式化成顯示用文字。 */
export type Conversion =
  | { mode: "absorbedByOther"; toDays: string }
  | { mode: "absorbsOther"; fromDays: string; toDays: string };

interface AppliedCard {
  /** 兌換後生效的那一列；被吸收時是吸收者的列，不是兌換卡種的 */
  subscription: HeldSubscription;
  /** true 為延期，false 為首次啟用或過期後重新開始 */
  isContinue: boolean;
  conversion: Conversion | null;
}

export type Redemption = AppliedCard & { card: SubscribeCardRow };

/** 女神石 price of a purchase, by the number of month cards in it. */
const MONTH_CARD_PRICES: ReadonlyMap<number, number> = new Map([
  [1, 50 * 10000],
  [3, 135 * 10000],
  [5, 220 * 10000],
]);

// 兌換交易的重試上限：首次嘗試 + 最多 2 次重試 = 總共 3 次。
// 見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §7。
const REDEEM_MAX_ATTEMPTS = 3;
// subscribe_user 的既有複合唯一鍵（見 20221025034215_create_subscribe_user_table.js），
// 只有「首次建立」INSERT 競態撞到這個鍵時才視為可重試的 ER_DUP_ENTRY。
const SUBSCRIBE_USER_UNIQUE = "subscribe_user_user_id_subscribe_card_key_unique";
const DAY_MS = 24 * 60 * 60 * 1000;

function fail(code: ExchangeErrorCode): Error & { code: ExchangeErrorCode } {
  return Object.assign(new Error(code), { code });
}

/**
 * 用女神石購買月卡。
 *
 * 「讀餘額 → 判斷 → 發卡 → 扣款」整段同一交易，且先鎖同玩家再讀：
 *   1. 鎖 user 列（platform_id 為 UNIQUE，setProfile 已 ensureUser）—— 同一玩家的並發購買
 *      在這裡序列化；查無列時 FOR UPDATE 只會拿到 gap lock、擋不住另一筆，故 fail closed。
 *   2. 拿到鎖之後才在同一條交易連線上讀餘額，看得到前一筆已 commit 的扣款，不會沿用
 *      交易外的舊餘額。
 *   3. issue + deduct 維持原順序，任一步失敗整筆回滾。
 * 只保證「購卡對購卡」不重複成交；其他女神石消費路徑不取這把 user 鎖，不在此保證範圍。
 *
 * @param count 1、3 或 5
 * @returns 發給玩家的序號
 * @throws code 為 USER_NOT_FOUND / NOT_ENOUGH_MONEY，或 issue、帳本、資料庫的錯誤
 */
export async function buyMonthCards(
  userId: string,
  count: number
): Promise<NewSubscribeCardCoupon[]> {
  const cost = MONTH_CARD_PRICES.get(count);
  if (cost === undefined) throw new Error("Invalid number");

  return await transaction(async trx => {
    if (!(await UserModel.lockByPlatformId(userId, trx))) throw fail("USER_NOT_FOUND");

    const balance = await StoneLedgerService.lockBalance(userId, trx);
    if (balance < cost) throw fail("NOT_ENOUGH_MONEY");

    const coupons = await SubscribeCardCouponService.issue(
      { cardKey: "month", count, issuedBy: "system" },
      trx
    );
    await StoneLedgerService.deduct({ userId, amount: cost, kind: "buy_month_card", trx });
    return coupons;
  });
}

/** 折算天數顯示：取到小數 1 位，整數不帶 ".0"（15 天、5.5 天）。 */
function formatDays(ms: number): string {
  return String(Math.round((ms / DAY_MS) * 10) / 10);
}

/**
 * subscribe_user.start_at / end_at 是 MySQL TIMESTAMP（無小數秒），INSERT/UPDATE 時
 * 會四捨五入到最近的整秒 —— 代表寫入的「現在」有可能被無條件進位成比真實時間點更晚
 * （最多 +500ms）。折算把某張卡的 end_at 設成 now 用來表示「立刻結束」時，若真的被進位，
 * 下一筆幾乎同時抵達的並發交易讀回這個 end_at 可能仍判定為「尚未到期」，導致同一張卡
 * 被折算兩次。無條件捨去到整秒可保證寫入值不會晚於任何後續交易讀到的真實時間，
 * 徹底消除這個進位造成的競態視窗。
 */
function floorToSecond(at: Moment): Date {
  return new Date(Math.floor(at.valueOf() / 1000) * 1000);
}

function isRetryable(error: unknown): boolean {
  const { code, sqlMessage, message } = errorInfo(error);
  if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT") return true;
  return (
    code === "ER_DUP_ENTRY" && `${sqlMessage} ${message ?? ""}`.includes(SUBSCRIBE_USER_UNIQUE)
  );
}

/** 未過期則從原到期日延長；已過期（end_at <= now）則從 now 重新開始。 */
function renew(
  row: SubscribeUserRow,
  card: SubscribeCardRow,
  now: Moment
): { subscription: SubscribeUserRow; isContinue: boolean } {
  const endAt = moment(row.end_at);
  if (endAt.isSameOrBefore(now)) {
    return {
      subscription: {
        ...row,
        start_at: now.toDate(),
        end_at: now.clone().add(card.duration, "days").toDate(),
      },
      isContinue: false,
    };
  }
  return {
    subscription: { ...row, end_at: endAt.add(card.duration, "days").toDate() },
    isContinue: true,
  };
}

/**
 * 兌換卡種被持有中的 `absorber` 吸收：完全不建立或延長兌換卡種自己的列，改把它的整段
 * duration 折算進吸收者。
 */
async function extendAbsorber(
  absorber: SubscribeUserRow,
  card: SubscribeCardRow,
  trx: Transaction
): Promise<AppliedCard> {
  const absorberCard = await SubscribeCard.findByKey(absorber.subscribe_card_key, trx);
  const convertedMs = absorberCard
    ? SubscriptionService.convertDurationByPrice(
        card.duration * DAY_MS,
        card.price,
        absorberCard.price
      )
    : 0;
  const endAt = new Date(absorber.end_at.getTime() + convertedMs);
  await SubscribeUser.update(absorber.id, { end_at: endAt }, trx);
  return {
    subscription: { ...absorber, end_at: endAt },
    // 對玩家而言這是「延期」而非「首次啟用」：吸收者本來就有效，只是到期日變晚。
    isContinue: true,
    conversion: { mode: "absorbedByOther", toDays: formatDays(convertedMs) },
  };
}

/** 結束被 `card` 吸收的 `absorbed`，回傳它的剩餘時間折算成多少 `card` 的時間。 */
async function endAbsorbed(
  absorbed: SubscribeUserRow,
  card: SubscribeCardRow,
  now: Moment,
  trx: Transaction
): Promise<{ bonusMs: number; conversion: Conversion }> {
  const absorbedCard = await SubscribeCard.findByKey(absorbed.subscribe_card_key, trx);
  const remainingMs = absorbed.end_at.getTime() - now.valueOf();
  const bonusMs = absorbedCard
    ? SubscriptionService.convertDurationByPrice(remainingMs, absorbedCard.price, card.price)
    : 0;
  // 月卡被 Plus 吸收就一律當下結束（end_at = now），不管折算出多少加成——
  // 折算金額只影響加到 Plus 的時間，被吸收卡種「結束」這件事本身不看金額。
  // 用 floorToSecond 而非 now.toDate()：避免 TIMESTAMP 欄位的秒級進位讓並發交易
  // 誤判這張卡仍有效而重複折算（見 floorToSecond 註解）。
  await SubscribeUser.update(absorbed.id, { end_at: floorToSecond(now) }, trx);
  return {
    bonusMs,
    conversion: {
      mode: "absorbsOther",
      fromDays: formatDays(remainingMs),
      toDays: formatDays(bonusMs),
    },
  };
}

/** 把 `card` 的時長寫進玩家的訂閱；`subscriptions` 是已鎖住的全部訂閱列。 */
async function applyCard(
  userId: string,
  card: SubscribeCardRow,
  subscriptions: readonly SubscribeUserRow[],
  now: Moment,
  trx: Transaction
): Promise<AppliedCard> {
  // 恰好到期（end_at === now）或已過期一律視為非有效、不折算。
  const firstActiveOf = (keys: readonly string[]): SubscribeUserRow | undefined =>
    keys
      .map(key =>
        subscriptions.find(
          row => row.subscribe_card_key === key && SubscribeUser.isActiveAt(row, now.toDate())
        )
      )
      .find(row => row !== undefined);

  // 兌換卡種是否被某張「持有中」的卡種吸收？（例：持有有效 Plus 時兌換月卡）
  const absorber = firstActiveOf(SubscriptionService.supersedingKeysOf(card.key));
  if (absorber) return await extendAbsorber(absorber, card, trx);

  // 兌換卡種是否吸收某張「持有中」的卡種？（例：持有有效月卡時兌換 Plus）
  const absorbed = firstActiveOf(SubscriptionService.keysSupersededBy(card.key));
  const { bonusMs, conversion } = absorbed
    ? await endAbsorbed(absorbed, card, now, trx)
    : { bonusMs: 0, conversion: null };
  const withBonus = (endAt: Date): Date =>
    bonusMs > 0 ? new Date(endAt.getTime() + bonusMs) : endAt;

  const existing = subscriptions.find(row => row.subscribe_card_key === card.key);
  if (existing) {
    const renewed = renew(existing, card, now);
    const subscription = {
      ...renewed.subscription,
      end_at: withBonus(renewed.subscription.end_at),
    };
    await SubscribeUser.update(existing.id, subscription, trx);
    return { subscription, isContinue: renewed.isContinue, conversion };
  }

  const subscription = {
    user_id: userId,
    subscribe_card_key: card.key,
    start_at: now.toDate(),
    end_at: withBonus(now.clone().add(card.duration, "days").toDate()),
  };
  await SubscribeUser.create(subscription, trx);
  return { subscription, isContinue: false, conversion };
}

async function redeemInTransaction(
  trx: Transaction,
  serialNumber: string,
  userId: string
): Promise<Redemption> {
  // KTD11 lock order: user → coupon → all subscribe rows → preference.
  // A missing user row only yields a gap lock, not the per-user mutex this flow requires.
  if (!(await UserModel.lockByPlatformId(userId, trx))) throw fail("USER_NOT_FOUND");
  const now = moment();
  const coupon = await SubscribeCardCoupon.lockBySerialNumber(serialNumber, trx);
  if (!coupon) throw fail("SERIAL_NOT_FOUND");
  if (coupon.status === SubscribeCardCoupon.status.used) throw fail("SERIAL_USED");

  const card = await SubscribeCard.findByKey(coupon.subscribe_card_key, trx);
  if (!card) throw fail("CARD_NOT_FOUND");

  const subscriptions = await SubscribeUser.lockAllByUser(userId, trx);
  const wasActive = SubscribeUser.hasActiveAutoMatchAt(subscriptions, now.toDate());
  const preference = await UserAutoPreference.lockByUserId(userId, trx);

  const applied = await applyCard(userId, card, subscriptions, now, trx);

  const becameActive =
    !wasActive && SubscribeUser.hasActiveAutoMatchAt([applied.subscription], now.toDate());
  if (becameActive) {
    const reset = {
      auto_match_enabled: 0,
      auto_match_generation: (preference?.auto_match_generation ?? 0) + 1,
      auto_match_bet_enabled: 0,
      auto_match_bet_generation: (preference?.auto_match_bet_generation ?? 0) + 1,
    };
    if (preference) {
      await UserAutoPreference.updateByUserId(userId, reset, trx);
    } else {
      await UserAutoPreference.create({ user_id: userId, ...reset }, trx);
    }
  }

  await SubscribeCardCoupon.markUsed(coupon.id, { usedAt: now.toDate(), usedBy: userId }, trx);
  return { ...applied, card };
}

/**
 * 兌換單一序號整段包在同一交易，鎖序固定為 user → coupon → 該 user 所有
 * subscribe_user → user_auto_preference。以同一個 `now` 判 Plus 資格；只有 inactive→active
 * 才 reset 新自動配對 consent 並遞增 generation，舊 auto flags/cap 不動。
 *
 * 期中升級折算（見 docs/plans/2026-09-09-sponsorship-subscription-roadmap.md §5
 * 「2026-09-23 Plus 售價與折算決策」）：月卡與 Plus 不並存，哪些卡種折算進哪張由
 * SubscribeCard.SUPERSEDED_BY 推導（不寫死字串），分兩種情況：
 *   - 兌換卡種吸收其他持有中的卡種（例如持有有效月卡時兌換 Plus）：被吸收卡種立刻
 *     結束（end_at = now），剩餘時間依單價比例折算加到本次兌換卡種的 end_at。
 *   - 兌換卡種被其他持有中的卡種吸收（例如持有有效 Plus 時兌換月卡）：完全不建立或
 *     延長被兌換卡種自己的列，改把它的整段 duration 折算加到吸收者的 end_at。
 * 兩種情況全部落在 lockAllByUser 已鎖住的同一批列內，並發兌換靠這把既有的
 * 「鎖住該 user 全部 subscribe_user 列」序列化，不需要額外鎖。
 *
 * MySQL deadlock / 鎖等待逾時 / 首次建立時的唯一鍵 INSERT 競態，整個交易重新來過，
 * 最多額外重試 2 次；其餘錯誤（含序號不存在/已使用/查無卡片）一律不重試、直接拋出。
 * @throws code 為 ExchangeErrorCode 的錯誤，或資料庫的錯誤
 */
export async function redeem(serialNumber: string, userId: string): Promise<Redemption> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await transaction(trx => redeemInTransaction(trx, serialNumber, userId));
    } catch (error) {
      if (!isRetryable(error) || attempt >= REDEEM_MAX_ATTEMPTS) throw error;
    }
  }
}
