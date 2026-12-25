import { trim } from "lodash";
import minimist from "minimist";
import { text } from "../../lib/bot";
import * as AliasService from "../../service/command/AliasService";
import * as i18n from "../../util/i18n";

/** What this command uses of the bot context. */
interface BotContext {
  event: { message: { text: string } };
  replyText: (message: string) => unknown;
}

/** 新增別名 */
async function alias(context: BotContext): Promise<void> {
  const message = context.event.message.text;
  const { _: words } = minimist(message.split(" "));

  if (words.length === 1) {
    await context.replyText(i18n.__("message.alias.add_usage"));
    return;
  }

  const definition = message.replace(String(words[0]), "").trim();
  const [newAlias = "", command] = trim(definition, '"').split("=");
  if (command === undefined) throw new TypeError("An alias is defined as <alias>=<command>");

  await AliasService.setAlias(newAlias, command);
  await context.replyText(`${newAlias} 已經設定成 ${command}`);
}

export const adminRouter = [text(/^[!]alias/, alias)];
