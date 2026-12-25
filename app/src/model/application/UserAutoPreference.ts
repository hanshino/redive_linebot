import { sql, type Insertable, type Selectable, type Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { UserAutoPreference as UserAutoPreferenceTable } from "../schema.generated";
import { activeAt } from "./SubscribeUser";

export type UserAutoPreferenceRow = Selectable<UserAutoPreferenceTable>;
export type NewUserAutoPreference = Insertable<UserAutoPreferenceTable>;
export type UserAutoPreferenceChanges = Updateable<UserAutoPreferenceTable>;

export type WorldBossPreference = Pick<
  UserAutoPreferenceRow,
  "user_id" | "auto_world_boss" | "auto_world_boss_mode"
>;

export type AutoMatchCandidate = Pick<
  UserAutoPreferenceRow,
  | "user_id"
  | "auto_match_generation"
  | "auto_match_bet_enabled"
  | "auto_match_bet_generation"
  | "auto_match_bet_cap"
>;

/** A user who never saved a preference has no row. */
export async function findByUserId(
  userId: string,
  trx?: Executor | null
): Promise<UserAutoPreferenceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
}

/**
 * 交易內鎖住該使用者的偏好列（若存在）再讀。用於 KTD11 re-consent 與 KTD12 PUT 的寫入，
 * 以及 worker 每場執行時重讀即時 generation／cap。查無回 undefined。
 */
export async function lockByUserId(
  userId: string,
  trx: Executor
): Promise<UserAutoPreferenceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference")
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

export async function create(
  preference: NewUserAutoPreference,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx).insertInto("user_auto_preference").values(preference).execute();
}

export async function updateByUserId(
  userId: string,
  changes: UserAutoPreferenceChanges,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("user_auto_preference")
    .set(changes)
    .where("user_id", "=", userId)
    .execute();
}

/** Switches the nightly gacha on for these users, keeping the rest of an existing row. */
export async function enableAutoDailyGacha(
  userIds: readonly string[],
  trx?: Executor | null
): Promise<void> {
  if (userIds.length === 0) return;
  await queryBuilder(trx)
    .insertInto("user_auto_preference")
    .values(userIds.map(userId => ({ user_id: userId, auto_daily_gacha: 1 })))
    .onDuplicateKeyUpdate({ auto_daily_gacha: sql<number>`VALUES(auto_daily_gacha)` })
    .execute();
}

/** The world boss columns of the rows that exist for these users. */
export async function listWorldBossByUsers(
  userIds: readonly string[],
  trx?: Executor | null
): Promise<WorldBossPreference[]> {
  if (userIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference")
    .select(["user_id", "auto_world_boss", "auto_world_boss_mode"])
    .where("user_id", "in", userIds)
    .execute();
}

/** Of these users, those with the nightly gacha on who have not drawn between `start` and `end`. */
export async function listAutoGachaTargets(
  userIds: readonly string[],
  { start, end }: { start: Date; end: Date },
  trx?: Executor | null
): Promise<Pick<UserAutoPreferenceRow, "user_id" | "auto_daily_gacha_mode">[]> {
  if (userIds.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference as uap")
    .leftJoin("gacha_record as gr", join =>
      join
        .onRef("gr.user_id", "=", "uap.user_id")
        .on("gr.created_at", ">=", start)
        .on("gr.created_at", "<=", end)
    )
    .select(["uap.user_id", "uap.auto_daily_gacha_mode"])
    .distinct()
    .where("uap.user_id", "in", userIds)
    .where("uap.auto_daily_gacha", "=", 1)
    .where("gr.id", "is", null)
    .execute();
}

/** 已開啟自動配對、且 `now` 當下持有任一張 `cardKeys` 的玩家，依 user_id ASC、不重複。 */
export async function listAutoMatchCandidates(
  cardKeys: readonly string[],
  now: Date,
  trx?: Executor | null
): Promise<AutoMatchCandidate[]> {
  if (cardKeys.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("user_auto_preference as p")
    .innerJoin("subscribe_user as s", "s.user_id", "p.user_id")
    .select([
      "p.user_id",
      "p.auto_match_generation",
      "p.auto_match_bet_enabled",
      "p.auto_match_bet_generation",
      "p.auto_match_bet_cap",
    ])
    .distinct()
    .where("p.auto_match_enabled", "=", 1)
    .where("s.subscribe_card_key", "in", cardKeys)
    .where(activeAt(now, "s"))
    .orderBy("p.user_id", "asc")
    .execute();
}
