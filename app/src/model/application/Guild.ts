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
