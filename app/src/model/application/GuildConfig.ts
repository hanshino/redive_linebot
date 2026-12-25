import { queryBuilder, type Executor } from "../queryBuilder";

export interface StoredSender {
  senderName: string | null;
  senderIcon: string | null;
}

/** The feature switches of a group, or undefined when it has no row yet. */
export async function findConfig(guildId: string, trx?: Executor | null): Promise<unknown> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_config")
    .select("Config as config")
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
  return row?.config;
}

export async function insertConfig(
  guildId: string,
  config: object,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("guild_config")
    .values({ GuildId: guildId, Config: JSON.stringify(config), modifyDTM: new Date() })
    .execute();
}

export async function updateConfig(
  guildId: string,
  config: object,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_config")
    .set({ Config: JSON.stringify(config), modifyDTM: new Date() })
    .where("GuildId", "=", guildId)
    .execute();
}

/** The webhook of a group (null when unset), or undefined when the group has no row. */
export async function findDiscordWebhook(
  guildId: string,
  trx?: Executor | null
): Promise<string | null | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_config")
    .select("DiscordWebhook as webhook")
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
  return row?.webhook;
}

export async function setDiscordWebhook(
  guildId: string,
  webhook: string | null,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_config")
    .set({ DiscordWebhook: webhook })
    .where("GuildId", "=", guildId)
    .execute();
}

export async function setWelcomeMessage(
  guildId: string,
  message: string | null,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_config")
    .set({ WelcomeMessage: message })
    .where("GuildId", "=", guildId)
    .execute();
}

/** The welcome message of a group; "" when there is none. */
export async function getWelcomeMessage(guildId: string, trx?: Executor | null): Promise<string> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_config")
    .select("WelcomeMessage as message")
    .where("GuildId", "=", guildId)
    .where("WelcomeMessage", "is not", null)
    .where("WelcomeMessage", "<>", "")
    .executeTakeFirst();
  return row?.message ?? "";
}

export async function findSender(
  guildId: string,
  trx?: Executor | null
): Promise<StoredSender | undefined> {
  return await queryBuilder(trx)
    .selectFrom("guild_config")
    .select(["SenderName as senderName", "SenderIcon as senderIcon"])
    .where("GuildId", "=", guildId)
    .executeTakeFirst();
}

/** Changes the given sender fields; an absent one is left as it is. */
export async function updateSender(
  guildId: string,
  { senderName, senderIcon }: Partial<StoredSender>,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("guild_config")
    .set({
      ...(senderName === undefined ? {} : { SenderName: senderName }),
      ...(senderIcon === undefined ? {} : { SenderIcon: senderIcon }),
    })
    .where("GuildId", "=", guildId)
    .execute();
}

/** @returns how many rows were deleted */
export async function deleteConfigs(
  guildIds: readonly string[],
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("guild_config")
    .where("GuildId", "in", guildIds)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
