import { randomUUID } from "node:crypto";
import * as SubscribeCardCoupon from "../../model/subscription/SubscribeCardCoupon";
import type { NewSubscribeCardCoupon } from "../../model/subscription/SubscribeCardCoupon";
import type { Executor } from "../../model/queryBuilder";

// 與 app/bin/IssueSubscribeCard.ts 既有 CLI 門檻對齊：count > 100 一律拒絕。
// sponsorship 後台的 card_count 上限與此共用同一個常數，不另訂數字。
export const MAX_ISSUE_COUNT = 100;
export const ALLOWED_KEYS: ReadonlySet<string> = new Set(["month", "season", "month_plus"]);

export interface IssueInput {
  /** subscribe_card.key（目前為 "month"、"season" 或 "month_plus"） */
  cardKey: unknown;
  /** 張數，1 ~ MAX_ISSUE_COUNT */
  count: unknown;
  /** 發行者（"system" 或站務 LINE userId） */
  issuedBy: unknown;
  /** 贊助後台發卡時關聯的 sponsorship.id；CLI／購卡路徑一律不傳。 */
  sponsorshipId?: number | null;
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function isCardKey(value: unknown): value is string {
  return typeof value === "string" && ALLOWED_KEYS.has(value);
}

function isIssueCount(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_ISSUE_COUNT
  );
}

/**
 * 批次產生訂閱序號，寫入 subscribe_card_coupon。CLI（app/bin/IssueSubscribeCard.ts）、購卡
 * （SubscribeCardExchangeService.buyMonthCards）與贊助後台共用
 * （見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §6）。
 *
 * @returns 已寫入的序號列（含 serial_number）
 * @throws code 為 INVALID_CARD_KEY / INVALID_COUNT / INVALID_ISSUED_BY 的錯誤
 */
export async function issue(
  { cardKey, count, issuedBy, sponsorshipId = null }: IssueInput,
  trx?: Executor | null
): Promise<NewSubscribeCardCoupon[]> {
  if (!isCardKey(cardKey)) throw fail("INVALID_CARD_KEY");
  if (!isIssueCount(count)) throw fail("INVALID_COUNT");
  if (typeof issuedBy !== "string" || issuedBy === "") throw fail("INVALID_ISSUED_BY");

  const coupons = Array.from({ length: count }, () => ({
    subscribe_card_key: cardKey,
    serial_number: randomUUID(),
    status: SubscribeCardCoupon.status.unused,
    issued_by: issuedBy,
    sponsorship_id: sponsorshipId,
  }));

  await SubscribeCardCoupon.insert(coupons, trx);

  return coupons;
}
