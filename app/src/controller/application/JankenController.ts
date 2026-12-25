import { getClient, text } from "../../lib/bot";
import * as JankenMatchService from "../../service/JankenMatchService";
import type { SettledOutcome } from "../../service/JankenMatchService";
import * as JankenStandingsService from "../../service/JankenStandingsService";
import * as jankenTemplate from "../../templates/application/Janken";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import { notifyUnlocks } from "./unlockNotice";

/** What these commands use of the bot context. */
interface BotContext {
  event: {
    source: {
      type?: string;
      userId?: string;
      groupId?: string;
      displayName?: string;
      pictureUrl?: string;
    };
  };
  replyText: (message: string, options?: { sender: Sender }) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

interface CommandContext extends BotContext {
  event: BotContext["event"] & {
    message: { text: string; mention?: { mentionees?: Mentionee[] } };
  };
}

interface Mentionee {
  userId?: string;
  index: number;
  length: number;
}

interface Sender {
  name: string;
  iconUrl: string;
}

/** The data of a duel card's hand button (templates/application/Janken). */
interface DuelPayload {
  uuid?: string;
  /** 發起者 */
  userId: string;
  /** 被挑戰者 */
  targetUserId: string;
  betAmount?: number;
  type?: string;
}

/** The data of an arena card's hand button. */
interface ArenaPayload {
  /** 擂主 */
  userId: string;
  groupId: string;
  type?: string;
}

interface ProfileClient {
  getGroupMemberProfile: (groupId: unknown, userId: string) => Promise<unknown>;
}

interface MemberProfile {
  displayName: string | undefined;
  pictureUrl: string | undefined;
}

const lineClient: unknown = getClient("line");

const baseUrl = `https://${String(process.env["APP_DOMAIN"])}`;
const DEFAULT_ICON_URL = "https://i.imgur.com/469kcyB.png";
const UNKNOWN_PLAYER = "未知玩家";
const bountySender: Sender = {
  name: "懸賞官",
  iconUrl: `${baseUrl}/bot-assets/janken/bounty.png?v=${String(Date.now())}`,
};

function canLookUpMembers(client: unknown): client is ProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getGroupMemberProfile" in client &&
    typeof client.getGroupMemberProfile === "function"
  );
}

async function memberProfile(groupId: string | undefined, userId: string): Promise<MemberProfile> {
  if (!canLookUpMembers(lineClient)) throw new TypeError("The LINE client has no member lookup");
  const profile = await lineClient.getGroupMemberProfile(groupId, userId);
  const { displayName, pictureUrl }: { displayName?: unknown; pictureUrl?: unknown } =
    typeof profile === "object" && profile !== null ? profile : {};
  return {
    displayName: typeof displayName === "string" ? displayName : undefined,
    pictureUrl: typeof pictureUrl === "string" ? pictureUrl : undefined,
  };
}

/** The member's profile, or null when LINE cannot return it. */
async function memberProfileOrNull(
  groupId: string | undefined,
  userId: string
): Promise<MemberProfile | null> {
  return await memberProfile(groupId, userId).catch(() => null);
}

/** `value`, or `fallback` when it is absent or empty. */
function textOr(value: string | undefined, fallback: string): string {
  return value === undefined || value === "" ? fallback : value;
}

/** 查詢猜拳段位 */
async function queryRank(context: BotContext): Promise<void> {
  const { userId = "", displayName } = context.event.source;
  if (userId === "") return;

  const rank = await JankenStandingsService.getPlayerRank(userId);
  await context.replyFlex(
    `${textOr(displayName, "玩家")} 的猜拳段位：${rank.rankLabel}（積分 ${String(rank.elo)}）`,
    jankenTemplate.generateRankCard({ ...rank, displayName, baseUrl })
  );
}

/** The bet typed after the mention (e.g. /猜拳 @player 100); 0 without one. */
function betIn(message: string, { index, length }: Mentionee): number {
  const withoutMention = message.slice(0, index) + message.slice(index + length);
  const digits = /(\d+)\s*$/.exec(withoutMention)?.[1];
  return digits === undefined ? 0 : parseInt(digits, 10);
}

/** 實現決鬥功能，可以與其他人決鬥 */
async function duel(context: CommandContext): Promise<void> {
  const { text: rawText, mention } = context.event.message;
  const { groupId, type, displayName, pictureUrl, userId = "" } = context.event.source;
  const mentionees = mention?.mentionees ?? [];
  const [target] = mentionees;

  if (type !== "group") {
    await context.replyText(i18n.__("message.duel.only_in_group"));
    return;
  }
  if (target === undefined) {
    await context.replyText(i18n.__("message.duel.usage"));
    return;
  }
  if (mentionees.length > 1) {
    await context.replyText(i18n.__("message.duel.too_many_mentions"));
    return;
  }

  if (userId === "") {
    await context.replyText(i18n.__("message.duel.failed_to_get_user_id"));
    return;
  }

  const { userId: targetUserId = "" } = target;
  if (targetUserId === "") {
    await context.replyText(i18n.__("message.duel.failed_to_get_target_user_id"));
    return;
  }

  if (userId === targetUserId) {
    await context.replyText(i18n.__("message.duel.self_duel"));
    return;
  }

  const betAmount = betIn(rawText, target);
  const started = await JankenMatchService.startDuel({
    p1UserId: userId,
    p2UserId: targetUserId,
    betAmount,
  });
  if (started.status === "invalid_bet") {
    await context.replyText(i18n.__(started.error, { ...started.errorParams }));
    return;
  }
  if (started.status === "insufficient_funds") {
    await context.replyText(
      i18n.__("message.duel.insufficient_funds", { balance: started.balance })
    );
    return;
  }

  // 決鬥已成立（賭金已託管、被挑戰者可能已代選出拳）：查不到對手名字也要把決鬥卡發出去。
  const targetProfile = await memberProfileOrNull(groupId, targetUserId);
  const targetDisplayName = targetProfile?.displayName ?? UNKNOWN_PLAYER;

  const pkBubble = jankenTemplate.generateDuelCard({
    p1IconUrl: textOr(pictureUrl, DEFAULT_ICON_URL),
    p2IconUrl: targetProfile?.pictureUrl ?? DEFAULT_ICON_URL,
    p1Uid: userId,
    p2Uid: targetUserId,
    uuid: started.matchId,
    betAmount,
    title: "",
    baseUrl,
  });

  await context.replyText(
    i18n.__("message.duel.start", { displayName: displayName ?? "", targetDisplayName })
  );
  await context.replyFlex(
    `${textOr(displayName, "玩家")} 向 ${targetDisplayName} 發起猜拳決鬥`,
    pkBubble
  );
}

/**
 * 把一場已結算的對局回覆到群組：結果卡、成就通知、懸賞訊息。
 * 決鬥與擂台共用；p1 為發起者／擂主，p2 為被挑戰者／挑戰者。
 */
async function replyOutcome(context: BotContext, outcome: SettledOutcome): Promise<void> {
  const { p1UserId, p2UserId, p1Result, winnerUserId, winnerBounty = 0 } = outcome;
  const { groupId } = context.event.source;

  // 對局已經結算，查不到名字不該讓結果卡發不出去。
  const [p1Profile, p2Profile] = await Promise.all([
    memberProfileOrNull(groupId, p1UserId),
    memberProfileOrNull(groupId, p2UserId),
  ]);
  const p1Name = p1Profile?.displayName ?? UNKNOWN_PLAYER;
  const p2Name = p2Profile?.displayName ?? "未知挑戰者";
  const isDraw = p1Result === "draw";
  const winnerName = p1Result === "win" ? p1Name : p2Name;

  const resultBubble = jankenTemplate.generateResultCard({
    p1Name,
    p2Name,
    p1Choice: outcome.p1Choice,
    p2Choice: outcome.p2Choice,
    resultType: p1Result,
    winnerName,
    betAmount: outcome.betAmount,
    betWinAmount: outcome.betWinAmount,
    baseUrl,
    winnerStreak: outcome.winnerStreak,
    p1EloChange: outcome.p1EloChange,
    p2EloChange: outcome.p2EloChange,
    p1NewElo: outcome.p1NewElo,
    p2NewElo: outcome.p2NewElo,
  });

  await context.replyFlex(
    isDraw ? `${p1Name} 與 ${p2Name} 猜拳平手` : `${winnerName} 猜拳獲勝`,
    resultBubble
  );

  if (isDraw) return;

  for (const { userId, achievements } of outcome.unlocked) {
    await notifyUnlocks(context, userId, achievements);
  }

  if (outcome.loserBounty > 0) {
    await context.replyText(
      i18n.__("message.duel.streak_broken", {
        breakerName: winnerName,
        holderName: winnerUserId === p1UserId ? p2Name : p1Name,
        streak: outcome.loserPreviousStreak,
        bounty: outcome.loserBounty,
      }),
      { sender: bountySender }
    );
  }

  if (winnerBounty > 0 && outcome.winnerStreak >= 2) {
    await context.replyText(
      i18n.__("message.duel.streak_continue", {
        displayName: winnerName,
        streak: outcome.winnerStreak,
        bounty: winnerBounty,
      }),
      { sender: bountySender }
    );
  }
}

/** 決定出拳 (postback handler for action: "janken") */
export async function decide(
  context: BotContext,
  { payload }: { payload: DuelPayload }
): Promise<void> {
  const {
    uuid: matchId,
    userId: p1UserId,
    targetUserId: p2UserId,
    betAmount = 0,
    type: choice = "random",
  } = payload;
  const { userId = "", groupId = null } = context.event.source;

  const outcome = await JankenMatchService.playDuel({
    matchId,
    p1UserId,
    p2UserId,
    betAmount,
    userId,
    choice,
    groupId,
  });

  if (outcome.status === "expired") {
    await context.replyText(i18n.__("message.duel.match_expired"));
  } else if (outcome.status === "insufficient_funds") {
    await context.replyText(
      i18n.__("message.duel.insufficient_funds", { balance: outcome.balance })
    );
  } else if (outcome.status === "settled") {
    await replyOutcome(context, outcome);
  }
}

/** 實現挑戰功能，舉辦方可以接受任何人的挑戰 */
async function holdingChallenge(context: CommandContext): Promise<void> {
  const { userId = "", pictureUrl, displayName, groupId, type } = context.event.source;

  if (type !== "group") {
    await context.replyText(i18n.__("message.duel.only_in_group"));
    return;
  }

  if (userId === "") return;

  const [, title = ""] = context.event.message.text.split(/\s+/);

  const holderBubble = jankenTemplate.generateArenaCard({
    userId,
    groupId,
    iconUrl: textOr(pictureUrl, DEFAULT_ICON_URL),
    title,
    baseUrl,
  });

  await context.replyText(
    i18n.__("message.duel.holding_manual", { displayName: displayName ?? "" })
  );
  await context.replyFlex(`${textOr(displayName, "玩家")} 開擂台，來挑戰猜拳大賽`, holderBubble);
}

/** 挑戰/舉辦方出拳 (postback handler for action: "challenge") */
export async function challenge(
  context: BotContext,
  { payload }: { payload: ArenaPayload }
): Promise<void> {
  const { userId: holderUserId, groupId, type: choice = "random" } = payload;
  const { userId = "", displayName } = context.event.source;

  if (userId === "") return;

  DefaultLogger.info(
    `[Janken] ${userId} ${userId === holderUserId ? "holder" : "challenger"} action vs ${holderUserId}`
  );

  const outcome = await JankenMatchService.playArena({ groupId, holderUserId, userId, choice });

  if (outcome.status === "queued") {
    const holderProfile = await memberProfile(context.event.source.groupId, holderUserId);
    await context.replyText(
      i18n.__("message.duel.challenge_success", {
        targetDisplayName: holderProfile.displayName ?? UNKNOWN_PLAYER,
        displayName: displayName ?? "",
      })
    );
  } else if (outcome.status === "no_challenger") {
    DefaultLogger.info(`[Janken] ${holderUserId} has no challenger yet`);
  } else if (outcome.status === "settled") {
    await replyOutcome(context, outcome);
  }
}

export const router = [
  text(/^[.#/](猜拳段位|猜拳rank)/, queryRank),
  text(/^[.#/](猜拳)/, duel),
  text(/^[.#/](決鬥|duel)/, duel),
  text(/^[.#/](猜拳(擂台|(大|比)賽)|hold)/, holdingChallenge),
];
