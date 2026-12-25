import { queryBuilder, type Executor } from "../queryBuilder";

export interface GuildMembership {
  groupId: string;
  joinedDTM: Date | null;
  speakTimes: number | null;
  lastSpeakDTM: Date | null;
}

/** 取得用戶所在的群組 */
export async function fetchGuildInfoByUser(
  userId: string,
  trx?: Executor | null
): Promise<GuildMembership[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .select([
      "GuildId as groupId",
      "JoinedDTM as joinedDTM",
      "SpeakTimes as speakTimes",
      "LastSpeakDTM as lastSpeakDTM",
    ])
    .where("UserId", "=", userId)
    .where("Status", "=", 1)
    .execute();
}

/** 用戶目前是否在群組內（guild_members.Status = 1） */
export async function isActiveMember(
  guildId: string,
  userId: string,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_members")
    .select("ID")
    .where("GuildId", "=", guildId)
    .where("UserId", "=", userId)
    .where("Status", "=", 1)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

export async function fetchGuildMembers(
  guildId: string,
  trx?: Executor | null
): Promise<{ guildId: string; userId: string }[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(["GuildId as guildId", "UserId as userId"])
    .where("GuildId", "=", guildId)
    .where("Status", "=", 1)
    .execute();
}

/** One active row of `guild_members`. */
export interface ActiveMember {
  id: number;
  groupId: string;
  userId: string;
}

/** 1: the bot is in the group, 0: it left; undefined when the group has no row. */
export async function findStatus(
  guildId: string,
  trx?: Executor | null
): Promise<number | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("guild")
    .select("Status")
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
  return row?.Status;
}

export async function insertGuild(guildId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("guild")
    .values({ GuildId: guildId, CreateDTM: new Date() })
    .execute();
}

/** The bot is back in a group it had left. */
export async function reopen(guildId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild")
    .set({ Status: 1, CloseDTM: null })
    .where("Status", "=", 0)
    .where("GuildId", "=", guildId)
    .execute();
}

/** The bot left the group. */
export async function close(guildId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild")
    .set({ Status: 0, CloseDTM: new Date() })
    .where("Status", "=", 1)
    .where("GuildId", "=", guildId)
    .execute();
}

export async function listClosedBefore(date: Date, trx?: Executor | null): Promise<string[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("guild")
    .select("GuildId")
    .where("Status", "=", 0)
    .where("CloseDTM", "<", date)
    .execute();
  return rows.map(row => row.GuildId);
}

/** @returns how many rows were deleted */
export async function deleteGuilds(
  guildIds: readonly string[],
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("guild")
    .where("GuildId", "in", guildIds)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** Every group the user is or was in; status 1 while they are in it. */
export async function listMemberships(
  userId: string,
  trx?: Executor | null
): Promise<{ id: number; guildId: string; status: number }[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(["ID as id", "GuildId as guildId", "Status as status"])
    .where("UserId", "=", userId)
    .execute();
}

export async function insertMember(
  guildId: string,
  userId: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("guild_members")
    .values({ GuildId: guildId, UserId: userId, JoinedDTM: new Date() })
    .execute();
}

/** @param status 1: in the group, 0: left it now */
export async function setMemberStatus(
  guildId: string,
  userId: string,
  status: 0 | 1,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_members")
    .set({ Status: status, LeftDTM: status === 1 ? null : new Date() })
    .where("GuildId", "=", guildId)
    .where("UserId", "=", userId)
    .execute();
}

/** Records that a member just said something. */
export async function countSpeak(
  guildId: string,
  userId: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_members")
    .set(eb => ({ LastSpeakDTM: new Date(), SpeakTimes: eb("SpeakTimes", "+", 1) }))
    .where("UserId", "=", userId)
    .where("GuildId", "=", guildId)
    .execute();
}

export async function countActiveMembers(guildId: string, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(eb => eb.fn.countAll<number>().as("count"))
    .where("GuildId", "=", guildId)
    .where("Status", "=", 1)
    .executeTakeFirst();
  return row?.count ?? 0;
}

/** The active members of every group. */
export async function listActiveMembers(trx?: Executor | null): Promise<ActiveMember[]> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(["ID as id", "GuildId as groupId", "UserId as userId"])
    .where("Status", "=", 1)
    .execute();
}

/** Marks these memberships as left. */
export async function closeMembers(ids: readonly number[], trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_members")
    .set({ Status: 0, LeftDTM: new Date() })
    .where("ID", "in", ids)
    .execute();
}

/** @returns how many rows were deleted */
export async function deleteMembersOf(
  guildIds: readonly string[],
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("guild_members")
    .where("GuildId", "in", guildIds)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** Deletes the memberships that ended before `date`. @returns how many */
export async function deleteMembersLeftBefore(date: Date, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("guild_members")
    .where("LeftDTM", "<", date)
    .where("Status", "=", 0)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** Sets the speak count of every member of every group to zero. */
export async function resetSpeakTimes(trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).updateTable("guild_members").set({ SpeakTimes: 0 }).execute();
}
