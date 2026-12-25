import { sql } from "kysely";
import { queryBuilder, type Executor, type Transaction } from "../../queryBuilder";

/** One battle day, both ends included, as "YYYY-M-D HH:mm:ss" in the connection's time zone. */
export interface BattleDay {
  start: string;
  end: string;
}

export interface BattleFinish {
  userId: string;
  createDTM: Date;
}

// Bound as text: a Date would go through the time zone of the Node process.
const at = (time: string): ReturnType<typeof sql<Date>> => sql<Date>`${time}`;

/** 用戶當日是否已回報出完三刀 */
export async function hasFinished(
  guildId: string,
  userId: string,
  { start, end }: BattleDay,
  trx: Transaction
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_battle_finish")
    .select("id")
    .where("GuildId", "=", guildId)
    .where("UserId", "=", userId)
    .where(eb => eb.between("CreateDTM", at(start), at(end)))
    .executeTakeFirst();
  return row !== undefined;
}

/** 新增完成紀錄 */
export async function insertFinish(
  guildId: string,
  userId: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("guild_battle_finish")
    .values({ GuildId: guildId, UserId: userId })
    .execute();
}

/** 刪除用戶當日的完成紀錄 */
export async function deleteFinish(
  guildId: string,
  userId: string,
  { start, end }: BattleDay,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .deleteFrom("guild_battle_finish")
    .where("GuildId", "=", guildId)
    .where("UserId", "=", userId)
    .where(eb => eb.between("CreateDTM", at(start), at(end)))
    .execute();
}

/** 取得群組當日的完成紀錄 */
export async function getDayFinishList(
  guildId: string,
  { start, end }: BattleDay,
  trx?: Executor | null
): Promise<BattleFinish[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_battle_finish")
    .select(["UserId as userId", "CreateDTM as createDTM"])
    .where("GuildId", "=", guildId)
    .where(eb => eb.between("CreateDTM", at(start), at(end)))
    .execute();
}

/**
 * 取得該月份簽到表
 * @param month 1-12
 */
export async function getMonthFinishList(
  guildId: string,
  month: number,
  year: number,
  trx?: Executor | null
): Promise<BattleFinish[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_battle_finish")
    .select(["UserId as userId", "CreateDTM as createDTM"])
    .where("GuildId", "=", guildId)
    .where(sql<number>`month(${sql.ref("CreateDTM")})`, "=", month)
    .where(sql<number>`year(${sql.ref("CreateDTM")})`, "=", year)
    .execute();
}
