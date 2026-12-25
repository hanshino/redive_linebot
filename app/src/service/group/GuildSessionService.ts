import * as bot from "../../lib/bot";

/** 清除目前 bot engine 的群組 session */
export function clearLineSession(guildId: string): Promise<unknown> {
  const cleared: unknown = bot.clearLineSession(guildId);
  return Promise.resolve(cleared);
}
