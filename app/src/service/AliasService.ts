import config from "config";
import { redis } from "../util/redis";

const TTL_SECONDS = 7 * 24 * 60 * 60; // 7天到期
const REMEMBER_MS = 60 * 1000;

export interface Alias {
  alias: string;
  command: string;
}

const keyPrefix = (): string => `${config.get<string>("redis.prefix.alias")}:`;

// Listing the aliases makes Redis walk every key it holds, too much to do for each message.
// ponytail: per-process memory; with more than one bot process a new alias takes up to a minute
let remembered: { aliases: Promise<Alias[]>; until: number } | null = null;

/** Makes a message that starts with `alias` run `command` instead, for a week. */
export async function setAlias(alias: string, command: string): Promise<void> {
  await redis.set(`${keyPrefix()}${alias}`, command, {
    expiration: { type: "EX", value: TTL_SECONDS },
  });
  remembered = null;
}

/** The aliases to try on a message: listed at most once a minute, and again after `setAlias`. */
export async function currentAliases(): Promise<Alias[]> {
  if (remembered !== null && Date.now() < remembered.until) return await remembered.aliases;

  const listing = { aliases: listAliases(), until: Date.now() + REMEMBER_MS };
  remembered = listing;
  try {
    return await listing.aliases;
  } catch (error) {
    // The next message tries again.
    if (remembered === listing) remembered = null;
    throw error;
  }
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
