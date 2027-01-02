import { getClient } from "../../lib/bot";
import * as RaidEventService from "../../service/worldboss/RaidEventService";
import * as RaidRankingService from "../../service/worldboss/RaidRankingService";
import * as WorldBossAttackService from "../../service/worldboss/WorldBossAttackService";
import type { AttackResult } from "../../service/worldboss/WorldBossBattleService";
import { generateRaidBoard, generateRaidClosed } from "../../templates/worldboss/RaidBoard";
import { getLiffUri } from "../../templates/common";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { command } from "../common/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { type: string; userId?: string; groupId?: string } };
  state?: { guildConfig?: { WorldBossAttack?: string } };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

interface ProfileClient {
  getGroupMemberProfile: (groupId: unknown, userId: unknown) => Promise<unknown>;
}

const lineClient: unknown = getClient("line");
const WORLD_BOSS_LIFF_PATH = "/worldboss";
const TOP_SIZE = 3;
const IGNORED_CODES: ReadonlySet<unknown> = new Set([
  "DAILY_LIMIT_EXCEEDED",
  "ATTACK_COOLDOWN",
  "INVALID_ATTACK_TYPE",
]);
const STALE_ROUND_CODES: ReadonlySet<unknown> = new Set(["ROUND_CLEARED", "ROUND_STALE"]);
const NO_SEASON_CODES: ReadonlySet<unknown> = new Set([
  "SEASON_ENDED",
  "NO_ACTIVE_SEASON",
  "NO_ACTIVE_ROUND",
]);

async function topOf(board: "damage" | "puzzle", date: string) {
  const rows = await RaidRankingService.rankDay(board, date, TOP_SIZE);
  return rows.map(({ name, score }) => ({ name: name ?? "冒險者", score }));
}

/**
 * `#世界王` is a shared group board: the day's puzzle, the boss and the leaders of both boards.
 * Nothing about the person who typed it may appear.
 */
export async function showBattleStatus(context: BotContext): Promise<unknown> {
  const liffUri = getLiffUri("full", WORLD_BOSS_LIFF_PATH);
  const today = await RaidEventService.getToday();
  if (!today) {
    const upcoming = await RaidEventService.getUpcoming();
    const altText = upcoming ? `世界王預告：${upcoming.name}` : "世界王休息中";
    return await context.replyFlex(altText, generateRaidClosed({ upcoming, liffUri }));
  }
  const [damage, puzzle] = await Promise.all([
    topOf("damage", today.date),
    topOf("puzzle", today.date),
  ]);
  return await context.replyFlex(
    `世界王：${today.bossName}`,
    generateRaidBoard({ today, damage, puzzle, liffUri })
  );
}

/** The second line of an attack reply while the boss still stands. */
function remainingHpText({ attackedCycleNo, boss, round }: AttackResult): string {
  if (!round) throw new Error("ATTACKED_ROUND_MISSING");
  const maxHp = BigInt(round.max_hp);
  const percent = (BigInt(round.current_hp) * 100n + maxHp / 2n) / maxHp;
  const cycle = String(attackedCycleNo);
  const position = String(boss.position);
  return `\u3000 ${cycle} 輪 ${position} 號王「${boss.name}」剩餘 ${String(percent)}%`;
}

function canLookUpMembers(client: unknown): client is ProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getGroupMemberProfile" in client &&
    typeof client.getGroupMemberProfile === "function"
  );
}

/** The member's LINE name, or null when the profile carries none. */
async function memberName(groupId: unknown, userId: unknown): Promise<string | null> {
  if (!canLookUpMembers(lineClient)) throw new TypeError("The LINE client has no member lookup");
  const profile = await lineClient.getGroupMemberProfile(groupId, userId);
  if (typeof profile !== "object" || profile === null || !("displayName" in profile)) return null;
  const { displayName } = profile;
  const name = typeof displayName === "string" ? displayName.trim() : "";
  return name === "" ? null : name;
}

/** Handle a group attack postback using the shared attack service. */
export async function attackOnBoss(
  context: BotContext,
  { payload }: { payload?: { roundId?: unknown; attackType?: unknown } | null }
): Promise<void> {
  const source = context.event.source;
  if (source.type !== "group") return;
  if (context.state?.guildConfig?.WorldBossAttack !== "Y") return;

  const { roundId, attackType } = payload ?? {};

  let displayName = "未知玩家";
  try {
    displayName = (await memberName(source.groupId, source.userId)) ?? displayName;
  } catch (error) {
    DefaultLogger.warn("[world-boss-attack] profile lookup failed", error);
  }

  try {
    const { result } = await WorldBossAttackService.attack({
      userId: source.userId,
      roundId,
      attackType,
      displayName,
    });
    const damage = new Intl.NumberFormat("en-US").format(BigInt(result.effectiveDamage));
    const firstLine = `${displayName} 造成 ${damage} 傷害`;
    const secondLine = result.cleared
      ? WorldBossAttackService.clearText(displayName, result)
      : remainingHpText(result);
    await context.replyText(`${firstLine}\n${secondLine}`);
  } catch (error) {
    const { code } = errorInfo(error);
    // A postback that is not one of the card's own buttons is ignored like a spent one.
    if (IGNORED_CODES.has(code)) return;
    if (STALE_ROUND_CODES.has(code)) {
      await context.replyText("這隻王已被擊破，請打 #世界王 取得最新戰況");
      return;
    }
    if (NO_SEASON_CODES.has(code)) {
      await context.replyText("世界王賽季已結束或尚未開始");
      return;
    }
    DefaultLogger.error("[world-boss-attack] failed", error);
  }
}

export const router = [command("worldboss_status", /^[.#/](世界王|worldboss)$/i, showBattleStatus)];
