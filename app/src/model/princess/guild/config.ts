import { queryBuilder, type Executor } from "../../queryBuilder";

/** 群組戰隊設定 */
export interface BattleConfig {
  notifyToken: string;
  signMessage: string;
}

export async function findConfig(
  guildId: string,
  trx?: Executor | null
): Promise<(BattleConfig & { groupId: string }) | undefined> {
  return await queryBuilder(trx)
    .selectFrom("guild_battle_config")
    .select(["GuildId as groupId", "NotifyToken as notifyToken", "SignMessage as signMessage"])
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
}

export async function insertConfig(
  guildId: string,
  { notifyToken, signMessage }: BattleConfig,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("guild_battle_config")
    .values({ GuildId: guildId, NotifyToken: notifyToken, SignMessage: signMessage })
    .execute();
}

/** Changes the given fields; an absent one is left as it is. Returns whether the group has a row. */
export async function updateConfig(
  guildId: string,
  { notifyToken, signMessage }: Partial<BattleConfig>,
  trx?: Executor | null
): Promise<boolean> {
  const result = await queryBuilder(trx)
    .updateTable("guild_battle_config")
    .set({
      ...(signMessage === undefined ? {} : { SignMessage: signMessage }),
      ...(notifyToken === undefined ? {} : { NotifyToken: notifyToken }),
      modify_date: new Date(),
    })
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
  return result.numUpdatedRows === 1n;
}
