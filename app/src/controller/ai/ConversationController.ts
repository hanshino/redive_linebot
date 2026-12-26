import { sample } from "lodash";
import { route, router, withProps, type BotAction, type Route } from "../../lib/bot";
import * as GroupSpeakerService from "../../service/group/GroupSpeakerService";
import * as i18n from "../../util/i18n";
import * as OpenaiController from "./OpenaiController";
import { command, tracked } from "../command/tracked";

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

/** Matches a text that mentions the bot and contains `keyword`. */
const askBot = (keyword: string | RegExp, action: BotAction): Route =>
  route(({ event }) => {
    if (!event.isText) return false;
    const mentionees = event.message?.mention?.mentionees ?? [];
    if (!mentionees.some(mentionee => mentionee.isSelf === true)) return false;

    const message = event.text ?? "";
    return typeof keyword === "string" ? message.includes(keyword) : keyword.test(message);
  }, action);

/** 標記機器人、或群組閒聊觸發的回應；其餘交給下一個 middleware */
export function interactWithBot(
  _context: unknown,
  { next }: { next: BotAction }
): ReturnType<typeof router> {
  return router([
    askBot("你好", tracked("bot_greet", greet)),
    command("whos_problem", /(誰的問題|誰在搞)/, whosProblem),
    askBot(/.*/, withProps(OpenaiController.naturalLanguageUnderstanding, { next })),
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

/** 私訊沒有符合任何指令時的回應 */
export async function Nothing(context: BotContext): Promise<void> {
  if (context.platform === "line" && context.event.source.type === "user") {
    await context.replyText("沒有任何符合的指令");
  }
}
