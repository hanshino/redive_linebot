import config from "config";
import redis from "../util/redis";

const TTL_SECONDS = 7 * 24 * 60 * 60; // 7天到期

/** Makes a message that starts with `alias` run `command` instead, for a week. */
export async function setAlias(alias: string, command: string): Promise<void> {
  await redis.set(`${config.get<string>("redis.prefix.alias")}:${alias}`, command, {
    expiration: { type: "EX", value: TTL_SECONDS },
  });
}
