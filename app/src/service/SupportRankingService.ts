import * as Sponsorship from "../model/application/Sponsorship";
import * as UserModel from "../model/application/UserModel";

// 月數 = 實收金額換算：30 元 = 1 個月，無條件捨去。不看卡種／張數——促銷、折扣、
// 送卡（登記 0 元）都依實際付款金額計，排行榜才不會被卡種權重放大。
export const AMOUNT_PER_MONTH = 30;

export interface SupportMonths {
  /** user.id（非 LINE platform_id） */
  userId: number;
  months: number;
  firstReceivedAt: Date | string;
}

export interface PublicRanking {
  items: { rank: number; display_name: string; picture_url: string | null; months: number }[];
  total: number;
}

export interface SupportStatus {
  has_support: boolean;
  hidden: boolean;
  months: number;
  rank: number | null;
}

/** LINE userId → user.id，查無使用者回 null。 */
export async function findUserId(platformId: string): Promise<number | null> {
  return await UserModel.getId(platformId);
}

/**
 * 依 sponsorship 表，用單一 GROUP BY 聚合算出每位「已綁定付款人」的支持月數。
 *
 * 規則：
 * - 只計 user_id NOT NULL 的列（未綁定的 history 排除）。
 * - 月數 = FLOOR(Σamount / 30)，對個人總額捨去（零頭可累積）；FLOOR 在 JS 端做，
 *   避免 DECIMAL/DOUBLE 在 SQL 端做除法時的精度陷阱。
 * - 月數 <=0 的使用者不上榜。
 *
 * @returns 未排序（呼叫端依 months desc, firstReceivedAt asc, userId asc 排序）。
 */
export async function computeMonthsByUser(): Promise<SupportMonths[]> {
  const rows = await Sponsorship.totalsByUser();
  return rows
    .map(row => ({
      userId: row.userId,
      months: Math.floor(Number(row.totalAmount) / AMOUNT_PER_MONTH),
      firstReceivedAt: row.firstReceivedAt,
    }))
    .filter(row => row.months > 0);
}

/**
 * 排序＋排名：months desc, firstReceivedAt asc（早支持者優先）, userId asc。
 * Rank 是排除隱藏使用者「之後」的 1-based 名次（隱藏者不佔名次）。
 */
export function rankRows<T extends SupportMonths>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => {
    if (b.months !== a.months) return b.months - a.months;
    const at = new Date(a.firstReceivedAt).getTime() - new Date(b.firstReceivedAt).getTime();
    if (at !== 0) return at;
    return a.userId - b.userId;
  });
  return sorted.map((row, index) => ({ ...row, rank: index + 1 }));
}

/**
 * 依隱藏名單過濾＋排名，回傳可見清單（供 getPublicRanking / getMyStatus 共用同一份規則）。
 */
async function rankVisible(monthsRows: readonly SupportMonths[]) {
  const users = await UserModel.listSupportRankingUsers(monthsRows.map(row => row.userId));
  const userById = new Map(users.map(user => [user.id, user]));

  return rankRows(
    monthsRows.flatMap(row => {
      const user = userById.get(row.userId);
      return user?.hide_support_ranking === 0 ? [{ ...row, user }] : [];
    })
  );
}

function publicName(displayName: string | null): string {
  const name = displayName?.trim() ?? "";
  return name === "" ? "玩家" : name;
}

/**
 * 公開支持榜：只回可公開欄位，絕不含金額/卡種。
 * 隱藏名單（user.hide_support_ranking=true）先剔除再排名，名次因此往前遞補。
 * ponytail: 沒分頁，量小；成長到需要分頁時再加 limit/offset。
 */
export async function getPublicRanking(): Promise<PublicRanking> {
  const ranked = await rankVisible(await computeMonthsByUser());

  return {
    items: ranked.map(({ rank, months, user }) => ({
      rank,
      display_name: publicName(user.display_name),
      picture_url: user.picture_url === "" ? null : user.picture_url,
      months,
    })),
    total: ranked.length,
  };
}

/**
 * 個人支持狀態：`GET /support-rankings/me` 用。
 * 未知使用者（沒有 sponsorship 紀錄）一律回未上榜、未隱藏、0 個月。
 * @param userId user.id（非 LINE platform_id）
 */
export async function getMyStatus(userId: number): Promise<SupportStatus> {
  const [hidden, monthsRows] = await Promise.all([
    UserModel.isHiddenFromSupportRanking(userId),
    computeMonthsByUser(),
  ]);

  const months = monthsRows.find(row => row.userId === userId)?.months;
  if (months === undefined) return { has_support: false, hidden, months: 0, rank: null };
  if (hidden) return { has_support: true, hidden: true, months, rank: null };

  const ranked = await rankVisible(monthsRows);
  const rank = ranked.find(row => row.userId === userId)?.rank ?? null;
  return { has_support: true, hidden: false, months, rank };
}

/**
 * 更新個人隱藏偏好。呼叫端須先確認該使用者有支持資格（months>0），否則回 403（handler 層判斷）。
 */
export async function setHidden(userId: number, hidden: boolean): Promise<void> {
  await UserModel.setHiddenFromSupportRanking(userId, hidden);
}
