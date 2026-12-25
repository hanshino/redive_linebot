import { sql, type Insertable, type RawBuilder, type Selectable, type SqlBool } from "kysely";
import { pick } from "lodash";
import type { Moment } from "moment";
import { queryBuilder, type Executor } from "../queryBuilder";
import type {
  SubscribeCard as SubscribeCardTable,
  SubscribeUser as SubscribeUserTable,
} from "../schema.generated";
import { SUPERSEDED_BY, type CardKey } from "./SubscribeCard";

export type SubscribeUserRow = Selectable<SubscribeUserTable>;

const WRITABLE = ["user_id", "subscribe_card_key", "start_at", "end_at"] as const;
export type NewSubscribeUser = Pick<Insertable<SubscribeUserTable>, (typeof WRITABLE)[number]>;

/** A subscription's period, as a row or as a value about to be written. */
export interface SubscriptionPeriod {
  start_at: Date | string;
  end_at: Date | string;
}

export type ActiveSubscriptionRow = Pick<
  SubscribeUserRow,
  "subscribe_card_key" | "start_at" | "end_at"
> &
  Pick<Selectable<SubscribeCardTable>, "key" | "effects">;

export const eligibleAutoMatchCardKeys: readonly string[] = Object.freeze(["month_plus"]);

/**
 * 生效區間的定義：start_at <= now < end_at。這條規則只寫在這裡（JS 版）與 activeAt（SQL 版）。
 */
export function isActiveAt(row: SubscriptionPeriod, now: Date | string | number): boolean {
  const timestamp = new Date(now).getTime();
  return (
    new Date(row.start_at).getTime() <= timestamp && timestamp < new Date(row.end_at).getTime()
  );
}

/**
 * isActiveAt 的 SQL 版：可加到任何含 subscribe_user 的查詢的 WHERE。
 * @param alias subscribe_user 在該查詢裡的名稱
 */
export function activeAt(now: Date, alias = "subscribe_user"): RawBuilder<SqlBool> {
  return sql<SqlBool>`${sql.ref(`${alias}.start_at`)} <= ${now} and ${sql.ref(`${alias}.end_at`)} > ${now}`;
}

export function isEligibleCardKey(cardKey: string): boolean {
  return eligibleAutoMatchCardKeys.includes(cardKey);
}

export function hasActiveAutoMatchAt(
  rows: readonly (SubscriptionPeriod & { subscribe_card_key: string })[],
  now: Date | string | number
): boolean {
  return rows.some(row => isEligibleCardKey(row.subscribe_card_key) && isActiveAt(row, now));
}

export async function findAllByUser(
  userId: string,
  trx?: Executor | null
): Promise<SubscribeUserRow[]> {
  return await queryBuilder(trx)
    .selectFrom("subscribe_user")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("id", "asc")
    .execute();
}

/** 續期查找不可限於 Plus；所有訂閱按 id 鎖定，呼叫端先鎖 user。 */
export async function lockAllByUser(userId: string, trx: Executor): Promise<SubscribeUserRow[]> {
  return await queryBuilder(trx)
    .selectFrom("subscribe_user")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("id", "asc")
    .forUpdate()
    .execute();
}

export async function create(subscription: NewSubscribeUser, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).insertInto("subscribe_user").values(subscription).execute();
}

/** Writes only the subscription's own columns, so a whole row read earlier can be passed back. */
export async function update(
  id: number,
  changes: Partial<NewSubscribeUser>,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("subscribe_user")
    .set(pick(changes, WRITABLE))
    .where("id", "=", id)
    .execute();
}

/** @returns how many subscriptions ended before `now` and were deleted */
export async function deleteEndedBefore(now: Date, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("subscribe_user")
    .where("end_at", "<", now)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** 某玩家當下有效的訂閱，每張卡一列，帶卡片的 key 與 effects。 */
export async function listActiveWithCard(
  userId: string,
  now: Date,
  trx?: Executor | null
): Promise<ActiveSubscriptionRow[]> {
  return await queryBuilder(trx)
    .selectFrom("subscribe_user")
    .innerJoin("subscribe_card", "subscribe_card.key", "subscribe_user.subscribe_card_key")
    .select([
      "subscribe_user.subscribe_card_key",
      "subscribe_user.start_at",
      "subscribe_user.end_at",
      "subscribe_card.key",
      "subscribe_card.effects",
    ])
    .where("subscribe_user.user_id", "=", userId)
    .where(activeAt(now))
    .execute();
}

/** 當下持有任一張 `cardKeys` 的玩家，依字典序、不重複。 */
export async function listActiveUserIds(
  cardKeys: readonly string[],
  now: Date,
  trx?: Executor | null
): Promise<string[]> {
  if (cardKeys.length === 0) return [];
  const rows = await queryBuilder(trx)
    .selectFrom("subscribe_user")
    .select("user_id")
    .distinct()
    .where("subscribe_card_key", "in", cardKeys)
    .where(activeAt(now))
    .orderBy("user_id", "asc")
    .execute();
  return rows.map(row => row.user_id);
}

/** Players holding one of `cardKeys` that ends at `now` or later, whether or not it has begun. */
export async function listUserIdsNotEnded(
  cardKeys: readonly string[],
  now: Date,
  trx?: Executor | null
): Promise<string[]> {
  if (cardKeys.length === 0) return [];
  const rows = await queryBuilder(trx)
    .selectFrom("subscribe_user")
    .select("user_id")
    .distinct()
    .where("subscribe_card_key", "in", cardKeys)
    .where("end_at", ">=", now)
    .execute();
  return rows.map(row => row.user_id);
}

/**
 * 取得每日配給的使用者：持有有效的 `key` 卡，且 `now` 當天還沒發過。
 * 排除「當下持有有效覆蓋卡」的玩家（見 SubscribeCard.SUPERSEDED_BY）——
 * 例如持有中 month_plus 時，month 的每日配給不發（月卡倒數不受影響，本查詢不動 end_at）。
 */
export async function getDailyRation(
  { key, now }: { key: CardKey; now: Moment },
  trx?: Executor | null
): Promise<Pick<SubscribeUserRow, "user_id">[]> {
  const pointInTime = now.toDate();
  const dayStart = now.clone().startOf("day").toDate();
  const dayEnd = now.clone().endOf("day").toDate();
  const supersededByKeys = SUPERSEDED_BY[key] ?? [];

  let query = queryBuilder(trx)
    .selectFrom("subscribe_user")
    .select("user_id")
    .where("subscribe_card_key", "=", key)
    .where(activeAt(pointInTime))
    .where("user_id", "not in", eb =>
      eb
        .selectFrom("subscribe_job_log")
        .select("subscribe_job_log.user_id")
        .where("type", "=", `${key}_daily_ration`)
        .where("subscribe_job_log.created_at", ">=", dayStart)
        .where("subscribe_job_log.created_at", "<=", dayEnd)
    );

  if (supersededByKeys.length > 0) {
    query = query.where("user_id", "not in", eb =>
      eb
        .selectFrom("subscribe_user as superseding")
        .select("superseding.user_id")
        .where("superseding.subscribe_card_key", "in", supersededByKeys)
        .where(activeAt(pointInTime, "superseding"))
    );
  }

  return await query.execute();
}
