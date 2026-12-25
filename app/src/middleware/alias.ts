import * as AliasService from "../service/command/AliasService";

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

  const aliases = await AliasService.currentAliases();
  const { text } = context.event.message;

  // The longest, so that 抽卡 is not taken for 抽 followed by 卡.
  const [matched] = aliases
    .filter(candidate => text.startsWith(candidate.alias))
    .sort((a, b) => b.alias.length - a.alias.length);
  if (!matched) return next;

  context.event._rawEvent.message.text = text.replace(matched.alias, matched.command);
  return next;
}
