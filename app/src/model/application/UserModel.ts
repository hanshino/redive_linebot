import { sql, type Selectable, type Updateable } from "kysely";
import { queryBuilder, type Executor, type Transaction } from "../queryBuilder";
import type { User } from "../schema.generated";

export type UserRow = Selectable<User>;

/** The LINE profile fields the user table keeps. */
export interface LineProfileFields {
  displayName?: string | null | undefined;
  pictureUrl?: string | null | undefined;
  statusMessage?: string | null | undefined;
  language?: string | null | undefined;
}

export interface UserProfile {
  displayName: string;
  pictureUrl: string | null;
}

export interface UserDisplay {
  displayName: string | null;
  pictureUrl: string | null;
}

/** 空字串與缺值一律 null，讓呼叫端只有一種缺值型態。 */
function textOrNull(value: string | null): string | null {
  return value === "" ? null : value;
}

function nameOrNull(value: string | null): string | null {
  return textOrNull(value === null ? null : value.trim());
}

function uniquePlatformIds(platformIds: readonly unknown[]): string[] {
  return [
    ...new Set(platformIds.filter((id): id is string => typeof id === "string" && id !== "")),
  ];
}

/** 取得用戶資料庫編號（platformId 是平台 ID） */
export async function getId(platformId: string, trx?: Executor | null): Promise<number | null> {
  const row = await queryBuilder(trx)
    .selectFrom("user")
    .select("id")
    .where("platform_id", "=", platformId)
    .executeTakeFirst();
  return row?.id ?? null;
}

/** Locks the player's `user` row until the transaction ends. @returns false when there is no row */
export async function lockByPlatformId(platformId: string, trx: Transaction): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("user")
    .select("id")
    .where("platform_id", "=", platformId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
  return row !== undefined;
}

/** 更新用戶 LINE profile 資訊 */
export async function updateProfile(
  platformId: string,
  profile: LineProfileFields,
  trx?: Executor | null
): Promise<void> {
  const { displayName, pictureUrl, statusMessage, language } = profile;
  const updates: Updateable<User> = {};
  if (hasText(displayName)) updates.display_name = displayName;
  if (hasText(pictureUrl)) updates.picture_url = pictureUrl;
  if (statusMessage !== undefined) updates.status_message = statusMessage;
  if (hasText(language)) updates.language = language;

  if (Object.keys(updates).length === 0) return;
  await queryBuilder(trx)
    .updateTable("user")
    .set(updates)
    .where("platform_id", "=", platformId)
    .execute();
}

function hasText(value: string | null | undefined): value is string {
  return value !== undefined && value !== null && value !== "";
}

/** 取得用戶顯示資訊；沒有名字就當作沒有 */
export async function getProfile(
  platformId: string,
  trx?: Executor | null
): Promise<UserProfile | null> {
  const row = await queryBuilder(trx)
    .selectFrom("user")
    .select(["display_name", "picture_url"])
    .where("platform_id", "=", platformId)
    .executeTakeFirst();

  if (!hasText(row?.display_name)) return null;
  return { displayName: row.display_name, pictureUrl: textOrNull(row.picture_url) };
}

/**
 * 批次取顯示名稱，回 Map<platformId, displayName|null>。
 *
 * 存在的理由只有一個：讓「一批 user id → 一批名字」是一次查詢。呼叫端拿到 Map 之後就地
 * 查表，不要在迴圈裡呼叫 getProfile。查無或空字串一律 null，讓呼叫端只有一種缺值型態。
 */
export async function getDisplayNames(
  platformIds: readonly unknown[],
  trx?: Executor | null
): Promise<Map<string, string | null>> {
  const ids = uniquePlatformIds(platformIds);
  if (ids.length === 0) return new Map();
  const rows = await queryBuilder(trx)
    .selectFrom("user")
    .select(["platform_id", "display_name"])
    .where("platform_id", "in", ids)
    .execute();
  return new Map(rows.map(row => [row.platform_id, nameOrNull(row.display_name)]));
}

/**
 * 批次取顯示名稱＋頭像，回 Map<platformId, {displayName, pictureUrl}>（排行榜用）。
 * 跟 getDisplayNames 一樣是一次查詢；查無的 id 不在 Map 裡，空字串一律 null。
 */
export async function getProfiles(
  platformIds: readonly unknown[],
  trx?: Executor | null
): Promise<Map<string, UserDisplay>> {
  const ids = uniquePlatformIds(platformIds);
  if (ids.length === 0) return new Map();
  const rows = await queryBuilder(trx)
    .selectFrom("user")
    .select(["platform_id", "display_name", "picture_url"])
    .where("platform_id", "in", ids)
    .execute();
  return new Map(
    rows.map(row => [
      row.platform_id,
      { displayName: nameOrNull(row.display_name), pictureUrl: textOrNull(row.picture_url) },
    ])
  );
}

/** 依平台 ID 取得整列，欄位原樣不整理（名字可能是 null） */
export async function findByPlatformId(
  platformId: string,
  trx?: Executor | null
): Promise<UserRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user")
    .selectAll()
    .where("platform_id", "=", platformId)
    .limit(1)
    .executeTakeFirst();
}

/** 註冊至少 `days` 天的使用者平台 ID */
export async function listIdsRegisteredFor(days: number, trx?: Executor | null): Promise<string[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("user")
    .select("platform_id")
    .where("created_at", "<=", sql<Date>`DATE_SUB(NOW(), INTERVAL ${days} DAY)`)
    .execute();
  return rows.map(row => row.platform_id);
}

/** 依資料庫編號查找使用者（sponsorship 後台用：user_id 是 int PK，不是 platformId）。 */
export async function findById(id: number, trx?: Executor | null): Promise<UserRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user")
    .selectAll()
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
}

/**
 * 依資料庫編號批次取顯示資訊（贊助後台列表用），回 Map<id, {id, displayName, pictureUrl}>。
 * 一批 id 一次查詢；查無的 id 不在 Map 裡。
 */
export async function findDisplayByIds(
  ids: readonly unknown[],
  trx?: Executor | null
): Promise<Map<number, UserDisplay & { id: number }>> {
  const unique = [
    ...new Set(
      ids.filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0)
    ),
  ];
  if (unique.length === 0) return new Map();
  const rows = await queryBuilder(trx)
    .selectFrom("user")
    .select(["id", "display_name", "picture_url"])
    .where("id", "in", unique)
    .execute();
  return new Map(
    rows.map(row => [
      row.id,
      {
        id: row.id,
        displayName: nameOrNull(row.display_name),
        pictureUrl: textOrNull(row.picture_url),
      },
    ])
  );
}

/**
 * 玩家搜尋：platform_id 精確比對 OR display_name 模糊比對，供贊助後台選人用。
 * 手動跳脫 LIKE 萬用字元，避免呼叫端傳入 `%`/`_` 造成非預期的大量比對。
 *
 * 回傳含 `pictureUrl`：前端原本要為每個搜尋結果各打一次 `/api/profile/:userId`
 * 補頭像（N+1），這裡直接在同一次查詢帶出即可（見
 * docs/plans/2026-09-09-sponsorship-admin-v1-api.md §1）。
 */
export async function search(
  q: unknown,
  limit = 20,
  trx?: Executor | null
): Promise<(UserDisplay & { id: number; userId: string })[]> {
  const query = typeof q === "string" ? q.trim().slice(0, 50) : "";
  if (query === "") return [];
  const likeSafe = query.replace(/[\\%_]/g, ch => `\\${ch}`);

  const rows = await queryBuilder(trx)
    .selectFrom("user")
    .select(["id", "platform_id", "display_name", "picture_url"])
    .where(eb =>
      eb.or([eb("platform_id", "=", query), eb("display_name", "like", `%${likeSafe}%`)])
    )
    .limit(limit)
    .execute();

  return rows.map(row => ({
    id: row.id,
    userId: row.platform_id,
    displayName: nameOrNull(row.display_name),
    pictureUrl: textOrNull(row.picture_url),
  }));
}

/** 支持榜用：這些玩家的顯示資訊與隱藏偏好，欄位原樣不整理。 */
export async function listSupportRankingUsers(
  ids: readonly number[],
  trx?: Executor | null
): Promise<Pick<UserRow, "id" | "display_name" | "picture_url" | "hide_support_ranking">[]> {
  if (ids.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user")
    .select(["id", "display_name", "picture_url", "hide_support_ranking"])
    .where("id", "in", ids)
    .execute();
}

/** 玩家是否選擇不出現在支持榜；查無玩家視為沒有隱藏 */
export async function isHiddenFromSupportRanking(
  id: number,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("user")
    .select("hide_support_ranking")
    .where("id", "=", id)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined && row.hide_support_ranking !== 0;
}

export async function setHiddenFromSupportRanking(
  id: number,
  hidden: boolean,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("user")
    .set({ hide_support_ranking: hidden ? 1 : 0 })
    .where("id", "=", id)
    .execute();
}

/**
 * 確保用戶存在，不存在則自動建立
 * @returns 用戶資料庫編號
 */
export async function ensureUser(
  platformId: string,
  platform = "line",
  trx?: Executor | null
): Promise<number> {
  const existing = await getId(platformId, trx);
  if (existing !== null) return existing;

  const result = await queryBuilder(trx)
    .insertInto("user")
    .values({ platform, platform_id: platformId, created_at: new Date() })
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** 1 啟用、0 關閉；查無玩家回 undefined */
export async function findStatus(
  platformId: string,
  trx?: Executor | null
): Promise<number | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("user")
    .select("status")
    .where("platform_id", "=", platformId)
    .executeTakeFirst();
  return row?.status;
}

export async function insertUser(
  platformId: string,
  platform: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("user")
    .values({ platform, platform_id: platformId, created_at: new Date() })
    .execute();
}

/** 已關閉的玩家重新啟用 */
export async function reopen(platformId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("user")
    .set({ status: 1, closed_at: null })
    .where("status", "=", 0)
    .where("platform_id", "=", platformId)
    .execute();
}

/** 玩家封鎖或刪除好友 */
export async function close(platformId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("user")
    .set({ status: 0, closed_at: null })
    .where("status", "=", 1)
    .where("platform_id", "=", platformId)
    .execute();
}
