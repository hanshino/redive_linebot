import config from "config";
import { redis } from "../util/redis";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    message: { text: string };
    _rawEvent: { message: { text: string } };
  };
}

/**
 * 將別名進行替換
 */
export async function alias(context: BotContext, { next }: { next?: unknown }): Promise<unknown> {
  if (!context.event.isText) return next;

  const aliasPrefix = config.get<string>("redis.prefix.alias");
  const keys = await redis.keys(`${aliasPrefix}:*`);
  const aliases = await Promise.all(
    keys.map(async key => ({
      name: key.replace(`${aliasPrefix}:`, ""),
      command: await redis.get(key),
    }))
  );
  const { text } = context.event.message;

  const matched = aliases.find(({ name }) => text.startsWith(name));
  // An alias can expire between the two reads.
  if (!matched || matched.command === null) return next;

  context.event._rawEvent.message.text = text.replace(matched.name, matched.command);
  return next;
}
