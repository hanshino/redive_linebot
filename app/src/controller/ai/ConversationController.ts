import { sample } from "lodash";
import { route, router, type BotAction, type Route } from "../../lib/bot";
import * as GroupSpeakerService from "../../service/group/GroupSpeakerService";
import * as i18n from "../../util/i18n";
import * as OpenaiController from "./OpenaiController";
import { command, tracked } from "../common/tracked";
import { mentionText } from "./mentionText";

/** What these commands use of the bot context. */
interface BotContext {
  platform: string;
  event: {
    source: { type: string; groupId?: string };
    message: { quoteToken?: string };
  };
  reply: (messages: object[]) => unknown;
  replyText: (message: string, options?: object) => unknown;
}

type PrivateContext = Pick<BotContext, "platform"> &
  Parameters<typeof OpenaiController.chatPrivately>[0];

/** Matches a text that mentions the bot and says `pattern` to it. */
const askBot = (pattern: RegExp, action: BotAction): Route =>
  route(({ event }) => {
    if (!event.isText || !event.message) return false;
    const said = mentionText(event.message);
    return said !== null && pattern.test(said);
  }, action);

/** 標記機器人、或群組閒聊觸發的回應；其餘交給下一個 middleware */
export function interactWithBot(
  _context: unknown,
  { next }: { next: BotAction }
): ReturnType<typeof router> {
  return router([
    askBot(/^你好[啊呀嗎！!～~。\s]*$/, tracked("bot_greet", greet)),
    command("whos_problem", /(誰的問題|誰在搞)/, whosProblem),
    askBot(/^/, OpenaiController.answerMention),
    route("*", next),
  ]);
}

async function greet(context: BotContext): Promise<void> {
  await context.replyText("你好啊！");
}

/** One of the texts of a locale key that holds a list of them. */
function oneOf(key: string): string {
  const texts: unknown = i18n.__(key);
  return String(Array.isArray(texts) ? sample<unknown>(texts) : texts);
}

/** 誰的問題 */
async function whosProblem(context: BotContext): Promise<void> {
  const { type, groupId } = context.event.source;
  if (type !== "group" || groupId === undefined) return;
  const users = await GroupSpeakerService.recentSpeakers(groupId);
  const { quoteToken } = context.event.message;

  if (users.length === 1) {
    await context.replyText(oneOf("message.whos_problem_only_one"), { quoteToken });
    return;
  }

  await context.reply([
    {
      type: "textV2",
      text: oneOf("message.whos_problem"),
      sender: { name: "裁決者" },
      substitution: {
        user: { type: "mention", mentionee: { type: "user", userId: sample(users) } },
      },
      quoteToken,
    },
  ]);
}

/** 私訊沒有符合任何指令時：文字拿來跟布丁閒聊，其他的說明沒有這個指令 */
export async function Nothing(context: PrivateContext): Promise<void> {
  if (context.platform !== "line" || context.event.source.type !== "user") return;
  if (context.event.isText && (await OpenaiController.chatPrivately(context))) return;
  await context.replyText("沒有任何符合的指令，輸入「#使用說明」看看我會什麼");
}
