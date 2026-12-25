import config from "config";
import { redis } from "../util/redis";

const TTL_SECONDS = 7 * 24 * 60 * 60; // 7天到期

export interface Alias {
  alias: string;
  command: string;
}

const keyPrefix = (): string => `${config.get<string>("redis.prefix.alias")}:`;

/** Makes a message that starts with `alias` run `command` instead, for a week. */
export async function setAlias(alias: string, command: string): Promise<void> {
  await redis.set(`${keyPrefix()}${alias}`, command, {
    expiration: { type: "EX", value: TTL_SECONDS },
  });
}

/** Every alias in force, in name order. */
export async function listAliases(): Promise<Alias[]> {
  const prefix = keyPrefix();
  const keys = await redis.keys(`${prefix}*`);
  const aliases = await Promise.all(
    keys.map(async key => ({
      alias: key.slice(prefix.length),
      command: (await redis.get(key)) ?? "",
    }))
  );
  return aliases
    .filter(({ alias, command }) => alias !== "" && command !== "")
    .sort((a, b) => a.alias.localeCompare(b.alias, "zh-Hant"));
}
