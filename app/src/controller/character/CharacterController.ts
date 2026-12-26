import * as CharacterService from "../../service/character/CharacterService";
import type { RankUpQuote, RankUpResult } from "../../service/character/CharacterService";
import * as CharacterTemplate from "../../templates/character/Character";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import { command } from "../command/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string }; message: { text: string } };
  replyText: (message: string, options?: object) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

interface CommandProps {
  match: { groups?: Readonly<Record<string, string | undefined>> | undefined };
}

const RANK_UP_ERRORS = {
  not_found: "message.character.not_found",
  multiple_found: "message.character.multiple_found",
  rank_max: "message.character.rank_max",
  not_enough_stone: "message.character.not_enough_money",
  // Someone already ranked this character up between the quote and the payment.
  changed: "message.character.rank_max",
} as const;

/** The star whose artwork a character of `star` shows: pictures exist for 1, 3 and 6. */
function pictureStar(star: number): number {
  if (star === 2) return 1;
  if (star === 4 || star === 5) return 3;
  if (star === 1 || star === 3 || star === 6) return star;
  throw new Error("稀有度必須是 1, 3, 或 6");
}

/** The head image of the same character at `star`: the fifth digit of the file name is the star. */
function headImageAt(url: string, star: number): string {
  const parts = url.split("/");
  const [characterId = ""] = (parts.pop() ?? "").split(".");
  const picture = `${characterId.slice(0, 4)}${String(pictureStar(star))}${characterId.slice(5)}.png`;
  return [...parts, picture].join("/");
}

/** 升星 / 升滿星。"#升星 名稱" 顯示確認卡，"!升星 名稱" 才真的執行。 */
async function handleRankUp(
  context: BotContext,
  { match }: CommandProps,
  full: boolean
): Promise<void> {
  const name = match.groups?.["name"] ?? "";
  const { userId } = context.event.source;
  const confirmed = context.event.message.text.startsWith("!");

  let result: RankUpQuote | RankUpResult;
  try {
    result = confirmed
      ? await CharacterService.rankUp({ userId, name, full })
      : await CharacterService.quoteRankUp({ userId, name, full });
  } catch (error) {
    DefaultLogger.error(error);
    await context.replyText(
      i18n.__("message.error_contact_admin", { user_id: userId, error_key: "rank_up" })
    );
    return;
  }

  if (result.status !== "quote" && result.status !== "done") {
    await context.replyText(i18n.__(RANK_UP_ERRORS[result.status]));
    return;
  }

  const { character, fromStar, toStar, cost } = result;
  const messageKey = full ? "message.character.full_rank_up" : "message.character.rank_up";
  const rank = String(toStar);

  if (result.status === "quote") {
    await context.replyFlex(
      "升星確認",
      CharacterTemplate.generateRankupBubble({
        beforeHeadImage: headImageAt(character.headImage, fromStar),
        afterHeadImage: headImageAt(character.headImage, toStar),
        command: full ? "升滿星" : "升星",
        unitName: character.name,
      })
    );
    await context.replyText(
      i18n.__(`${messageKey}_confirm`, { cost: String(cost), name: character.name, rank })
    );
    return;
  }

  await context.replyText(i18n.__(`${messageKey}_success`, { name: character.name, rank }), {
    sender: { name: character.name, iconUrl: headImageAt(character.headImage, toStar) },
  });
}

const showManual =
  (key: string) =>
  (context: BotContext): Promise<unknown> =>
    context.replyText(i18n.__(key));

const rankUp =
  (full: boolean) =>
  (context: BotContext, props: CommandProps): Promise<void> =>
    handleRankUp(context, props, full);

export const router = [
  command("character_rankup", /^[!#/]升星\s(?<name>\S+)$/, rankUp(false)),
  command("character_rankup_manual", /^[!#/]升星$/, showManual("message.character.rank_up_manual")),
  command("character_full_rankup", /^[!#/]升滿星\s(?<name>\S+)$/, rankUp(true)),
  command(
    "character_full_rankup_manual",
    /^[!#/]升滿星$/,
    showManual("message.character.full_rank_up_manual")
  ),
];
