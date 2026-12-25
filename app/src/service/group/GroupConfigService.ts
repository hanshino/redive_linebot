import * as GuildConfig from "../../model/group/GuildConfig";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fieldsOf } from "../../util/requestBody";

const HOUR_SECONDS = 60 * 60;
const SENDER_SECONDS = 60;

/** The feature switches of a group, "Y" or "N" by feature name. */
export type GroupSwitches = Record<string, unknown>;

/** Who the bot answers as in a group; empty when the group has no row. */
export interface GroupSender {
  name?: string | null;
  iconUrl?: string | null;
}

const DEFAULT_SWITCHES = {
  Battle: "Y",
  PrincessCharacter: "Y",
  CustomerOrder: "Y",
  GlobalOrder: "Y",
  Gacha: "Y",
  PrincessInformation: "Y",
  WorldBossAttack: "N",
};

/** The switches of a group. A group seen for the first time is given the defaults. */
export async function fetchConfig(groupId: string): Promise<GroupSwitches> {
  const cached = await redis.get(redisKeys.groupConfig(groupId));
  if (cached !== null) return { ...fieldsOf(JSON.parse(cached)) };

  const stored = await GuildConfig.findConfig(groupId);
  if (stored === undefined) {
    // Two first events at once both insert: the second is a duplicate key, and changes nothing.
    GuildConfig.insertConfig(groupId, DEFAULT_SWITCHES).catch((error: unknown) => {
      DefaultLogger.error("[group-config] insert failed", error);
    });
  }
  const config = { ...fieldsOf(stored ?? DEFAULT_SWITCHES) };

  void redis.set(redisKeys.groupConfig(groupId), JSON.stringify(config), {
    expiration: { type: "EX", value: HOUR_SECONDS },
  });
  return config;
}

/** 寫入群組開關設定 */
export async function writeConfig(groupId: string, name: string, status: "Y" | "N"): Promise<void> {
  const config = await fetchConfig(groupId);
  config[name] = status;
  // 將快取清除，讓下次直接重新fetch
  void redis.del(redisKeys.groupConfig(groupId));
  await GuildConfig.updateConfig(groupId, config);
}

/** The Discord webhook of a group: "" when it has none, null when the group has no row. */
export async function getDiscordWebhook(groupId: string): Promise<string | null> {
  const cached = await redis.get(redisKeys.groupDiscordWebhook(groupId));
  if (cached !== null) return cached;

  const stored = await GuildConfig.findDiscordWebhook(groupId);
  if (stored === undefined) return null;
  const webhook = stored ?? "";
  void redis.set(redisKeys.groupDiscordWebhook(groupId), webhook, {
    expiration: { type: "EX", value: HOUR_SECONDS },
  });
  return webhook;
}

export async function setDiscordWebhook(groupId: string, webhook: string): Promise<void> {
  void redis.del(redisKeys.groupDiscordWebhook(groupId));
  await GuildConfig.setDiscordWebhook(groupId, webhook);
}

/** 將群組 Discord Webhook 解除綁定 */
export async function removeDicordWebhook(groupId: string): Promise<void> {
  void redis.del(redisKeys.groupDiscordWebhook(groupId));
  await GuildConfig.setDiscordWebhook(groupId, null);
}

export async function setWelcomeMessage(groupId: string, message: string | null): Promise<void> {
  await GuildConfig.setWelcomeMessage(groupId, message);
}

/** The welcome message of a group; "" when there is none. */
export async function getWelcomeMessage(groupId: string): Promise<string> {
  return await GuildConfig.getWelcomeMessage(groupId);
}

export async function setSenderName(groupId: string, name: string): Promise<void> {
  void redis.del(redisKeys.groupSender(groupId));
  await GuildConfig.updateSender(groupId, { senderName: name });
}

export async function setSenderIcon(groupId: string, icon: string): Promise<void> {
  void redis.del(redisKeys.groupSender(groupId));
  await GuildConfig.updateSender(groupId, { senderIcon: icon });
}

/** Sets both sender fields; null clears one. */
export async function setSender(
  groupId: string,
  { name, icon }: { name: string | null; icon: string | null }
): Promise<void> {
  void redis.del(redisKeys.groupSender(groupId));
  await GuildConfig.updateSender(groupId, { senderName: name, senderIcon: icon });
}

const isOptionalText = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === "string";

function isSender(value: unknown): value is GroupSender {
  const { name, iconUrl } = fieldsOf(value);
  return (
    typeof value === "object" && value !== null && isOptionalText(name) && isOptionalText(iconUrl)
  );
}

export async function getSender(
  groupId: string,
  option: { cache: boolean } = { cache: true }
): Promise<GroupSender> {
  const cached = option.cache ? await redis.get(redisKeys.groupSender(groupId)) : null;
  if (cached !== null) {
    const hit: unknown = JSON.parse(cached);
    if (isSender(hit)) return hit;
  }

  const stored = await GuildConfig.findSender(groupId);
  const sender = stored ? { name: stored.senderName, iconUrl: stored.senderIcon } : {};
  void redis.set(redisKeys.groupSender(groupId), JSON.stringify(sender), {
    expiration: { type: "EX", value: SENDER_SECONDS },
  });
  return sender;
}
