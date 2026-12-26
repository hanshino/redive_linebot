import { getClient } from "../../lib/bot";
import * as WorldBossAttackService from "../../service/worldboss/WorldBossAttackService";
import type { AttackResult } from "../../service/worldboss/WorldBossBattleService";
import * as SeasonService from "../../service/worldboss/WorldBossSeasonService";
import type { BattleStatus } from "../../service/worldboss/WorldBossSeasonService";
import * as WorldBossTemplate from "../../templates/worldboss/WorldBoss";
import { getLiffUri } from "../../templates/common";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import { command } from "../command/tracked";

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

/**
 * `#世界王` is a shared group board: season, cycle, the five boss snapshots and the
 * one LIFF link everybody uses. Nothing about the person who typed it may appear.
 */
export async function showBattleStatus(context: BotContext): Promise<unknown> {
  const status = await SeasonService.getBattleStatus();
  const attackEnabled =
    context.event.source.type === "group" && context.state?.guildConfig?.WorldBossAttack === "Y";
  const bubble = WorldBossTemplate.generateWorldBossReply({
    status,
    liffUri: getLiffUri("full", WORLD_BOSS_LIFF_PATH),
    attackEnabled,
  });
  return await context.replyFlex(buildAltText(status), bubble);
}

/** altText 帶出目前輪次與王名，通知列也看得出是哪一場戰況。 */
function buildAltText(status: BattleStatus | null): string {
  const first = status?.rounds[0];
  if (!status || status.ended || !first) return "世界王：目前沒有進行中的賽季";
  const names = status.rounds
    .map(round => round.name)
    .filter(name => name !== "")
    .join("、");
  const suffix = names === "" ? "" : `（${names}）`;
  return `世界王戰況：第 ${String(first.cycle_no)} 輪${suffix}`.slice(0, 400);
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
    const firstLine = `⚔️ ${displayName} 造成 ${damage} 傷害`;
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
