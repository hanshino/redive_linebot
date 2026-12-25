import config from "config";
import moment from "moment";
import * as AutoWorldBossJobLog from "../../model/worldboss/AutoWorldBossJobLog";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import * as WorldBossRound from "../../model/worldboss/WorldBossRound";
import type { RoundWithBoss } from "../../model/worldboss/WorldBossRound";
import type { Id } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import * as SubscriptionService from "../subscription/SubscriptionService";
import * as AttackService from "./WorldBossAttackService";
import type { Loadout } from "./WorldBossAttackService";
import * as BattleService from "./WorldBossBattleService";
import type { DailyCost } from "./WorldBossBattleService";
import * as SeasonService from "./WorldBossSeasonService";

// 每次「打錯目標」（ROUND_STALE／ROUND_CLEARED）允許重新挑目標的次數上限，避免與其他
// 玩家的併發攻擊造成無限重試。
const RETRY_BOUND = 3;
// 這三種錯誤代表「整個賽季當下不可用」，不是這個玩家的問題 —— 一旦出現，後面所有玩家
// 一定會遇到同樣的錯誤，繼續跑只是把同一件事再記錄一次 log，所以整批中止並只記一次。
const ABORT_BATCH_CODES = ["NO_ACTIVE_SEASON", "SEASON_ENDED", "NO_ACTIVE_ROUND"];

export interface AutoAttackTarget {
  user_id: string;
  /** "skill" spends skill attacks while the quota covers them; anything else is standard. */
  auto_world_boss_mode?: string | null;
}

export interface BatchCounters {
  hits: number;
  usersAttacked: number;
  usersSkipped: number;
  usersFailed: number;
}

/** `abortBatch: true` 代表整批要中止；其餘情況呼叫端會繼續處理下一位玩家。 */
export type UserOutcome = { abortBatch: false } | { abortBatch: true; error: string };

type RoundHp = Pick<RoundWithBoss, "id" | "current_hp" | "cleared_at">;

function messageOf(error: unknown): string {
  return String(errorInfo(error).message);
}

/** The nightly run: every entitled player's remaining quota, one player at a time. */
export async function runNightlyAttacks(): Promise<void> {
  const start = Date.now();

  const status = await SeasonService.getBattleStatus();
  if (!status || status.ended) {
    DefaultLogger.info("cron.auto_world_boss.abort reason=no_active_season");
    return;
  }
  const seasonId = status.season.id;

  const targets = await loadTargets();
  const targetCount = String(targets.length);
  DefaultLogger.info(`cron.auto_world_boss.start target_count=${targetCount}`);

  // 依規格逐一序列處理：每次攻擊本來就要搶賽季列的全域鎖，並行只會互相排隊，
  // 不會加速，反而讓「整批中止」的判斷變複雜。
  const counters: BatchCounters = { hits: 0, usersAttacked: 0, usersSkipped: 0, usersFailed: 0 };
  for (const target of targets) {
    const outcome = await attackForUser(target, seasonId, counters);
    if (outcome.abortBatch) {
      DefaultLogger.error(
        `cron.auto_world_boss.abort reason=${outcome.error} last_user_id=${target.user_id}`
      );
      break;
    }
  }

  DefaultLogger.info(
    [
      "cron.auto_world_boss.complete",
      `duration_ms=${String(Date.now() - start)}`,
      `target_count=${targetCount}`,
      `hits=${String(counters.hits)}`,
      `users_attacked=${String(counters.usersAttacked)}`,
      `users_skipped=${String(counters.usersSkipped)}`,
      `users_failed=${String(counters.usersFailed)}`,
    ].join(" ")
  );
}

/**
 * 找出今晚代打的目標使用者：當下有 auto_world_boss 權益（SubscriptionService）+
 * user_auto_preference.auto_world_boss 未被明確關閉。
 * 沒有 preference 列，或該列是本功能上線前建立、欄位為 NULL/未填，一律視為「預設開啟」；
 * 只有明確存了 0 才排除，對齊 AutoPreferenceService.loadPreference 的預設開啟語意。
 */
export async function loadTargets(): Promise<AutoAttackTarget[]> {
  const userIds = await SubscriptionService.listUserIdsWithEffect("auto_world_boss");
  const preferences = await UserAutoPreference.listWorldBossByUsers(userIds);
  const preferenceByUser = new Map(preferences.map(row => [row.user_id, row]));

  return userIds
    .map(userId => ({ userId, preference: preferenceByUser.get(userId) }))
    .filter(({ preference }) => (preference?.auto_world_boss ?? 1) === 1)
    .map(({ userId, preference }) => ({
      user_id: userId,
      auto_world_boss_mode: preference?.auto_world_boss_mode ?? null,
    }));
}

/**
 * 每一擊都要重新挑「當前 cycle 內尚未擊破、血量最低」的目標 —— HP 與 cycle 都可能因
 * 這次批次前面幾擊而改變，不能沿用上一擊挑到的名單。找不到（全部已破或無 round）回 null。
 */
export function pickLowestHpRound<T extends RoundHp>(
  rounds: readonly T[] | null | undefined
): T | null {
  let lowest: T | null = null;
  for (const round of rounds ?? []) {
    if (round.cleared_at || BigInt(round.current_hp) <= 0n) continue;
    if (!lowest || BigInt(round.current_hp) < BigInt(lowest.current_hp)) lowest = round;
  }
  return lowest;
}

function dailyCostLimit(): number {
  const limit = config.get<unknown>("worldboss.daily_cost_limit");
  if (typeof limit !== "number") {
    throw new TypeError("config worldboss.daily_cost_limit must be a number");
  }
  return limit;
}

/**
 * 單一玩家的代打迴圈：花光「今天剩餘」的世界王攻擊額度，不管手動已經打掉多少
 * （額度本身就是唯一權威，BattleService.attack 的交易內重算保證同一天重跑不會超打）。
 */
export async function attackForUser(
  target: AutoAttackTarget,
  seasonId: Id,
  counters: BatchCounters
): Promise<UserOutcome> {
  const userId = target.user_id;

  // 攻擊前重新確認資格（比照 AutoGacha 的 stillActive）：批次載入到實際攻擊之間，
  // 訂閱可能剛好過期或使用者關掉了偏好。
  const stillActive = await SubscriptionService.hasEffect(userId, "auto_world_boss").catch(
    () => false
  );
  if (!stillActive) {
    counters.usersSkipped += 1;
    return { abortBatch: false };
  }

  let loadout: Loadout;
  try {
    loadout = await AttackService.getLoadout(userId);
  } catch (error) {
    counters.usersFailed += 1;
    DefaultLogger.error(
      `[AutoWorldBossAttack] load progress/equipment failed for ${userId}: ${messageOf(error)}`
    );
    return { abortBatch: false };
  }
  const { standardCost, skillCost } = loadout.costs;

  // 安全上限：cost 至少為 1，理論上一天最多打 dailyLimit 次；實務上 standard/skill cost
  // 遠大於 1，這個上限只是防止任何未預期的 0-cost 情境造成無限迴圈。
  const dailyLimit = dailyCostLimit();
  let hits = 0;
  let skillHits = 0;
  let costSpent = 0;

  for (let i = 0; i < dailyLimit; i += 1) {
    let daily: DailyCost;
    try {
      daily = await BattleService.getRemainingDailyCost(userId);
    } catch (error) {
      counters.usersFailed += 1;
      DefaultLogger.error(
        `[AutoWorldBossAttack] quota check failed for ${userId}: ${messageOf(error)}`
      );
      break;
    }

    // 技能額度不夠時才降級普通攻擊；額度連普通攻擊都不夠就整個停止（規格明定的收尾條件）。
    if (daily.remaining < standardCost) break;
    const attackType =
      target.auto_world_boss_mode === "skill" && daily.remaining >= skillCost
        ? "skill"
        : "standard";

    const hit = await hitLowestRound({ userId, seasonId, attackType });
    if (hit.kind === "abort") return { abortBatch: true, error: hit.error };
    if (hit.kind === "failed") {
      counters.usersFailed += 1;
      DefaultLogger.error(`[AutoWorldBossAttack] ${hit.reason}`);
      return { abortBatch: false };
    }
    if (hit.kind === "exhausted") {
      // 重試次數用盡（連續撞 ROUND_STALE/ROUND_CLEARED）視為這一擊失敗但不影響其他玩家。
      DefaultLogger.error(
        `[AutoWorldBossAttack] retry bound exhausted for ${userId} after ${String(RETRY_BOUND)} attempts`
      );
      break;
    }
    // 這位玩家的額度已在別處被搶先用完，同樣停止但不算失敗。
    if (hit.kind === "quota-spent") break;

    hits += 1;
    if (attackType === "skill") skillHits += 1;
    costSpent += attackType === "skill" ? skillCost : standardCost;
    counters.hits += 1;
  }

  if (hits > 0) {
    counters.usersAttacked += 1;
    await logRun({ userId, hits, skillHits, costSpent });
  } else {
    counters.usersSkipped += 1;
  }
  return { abortBatch: false };
}

type HitOutcome =
  | { kind: "hit" | "quota-spent" | "exhausted" }
  | { kind: "abort"; error: string }
  | { kind: "failed"; reason: string };

/** 一擊：挑目標、攻擊；目標剛被別人打掉就重挑，最多 RETRY_BOUND 次。 */
async function hitLowestRound({
  userId,
  seasonId,
  attackType,
}: {
  userId: string;
  seasonId: Id;
  attackType: "standard" | "skill";
}): Promise<HitOutcome> {
  for (let attempt = 0; attempt < RETRY_BOUND; attempt += 1) {
    let rounds: RoundWithBoss[];
    try {
      ({ rounds } = await WorldBossRound.listCurrentCycle(seasonId));
    } catch (error) {
      return {
        kind: "failed",
        reason: `round lookup failed for ${userId}: ${messageOf(error)}`,
      };
    }
    const round = pickLowestHpRound(rounds);
    if (!round) return { kind: "abort", error: "NO_ACTIVE_ROUND" };

    try {
      await AttackService.autoAttack({ userId, roundId: round.id, attackType });
      return { kind: "hit" };
    } catch (error) {
      const { code } = errorInfo(error);
      if (code === "ROUND_STALE" || code === "ROUND_CLEARED") continue; // re-pick
      if (code === "DAILY_LIMIT_EXCEEDED") return { kind: "quota-spent" };
      const abort = ABORT_BATCH_CODES.find(candidate => candidate === code);
      if (abort !== undefined) return { kind: "abort", error: abort };
      return { kind: "failed", reason: `attack failed for ${userId}: ${messageOf(error)}` };
    }
  }
  return { kind: "exhausted" };
}

/**
 * 記錄今晚替這位玩家打了幾刀，給 LIFF 自動化頁顯示。同一天重跑只會花掉剩下的額度，
 * 所以用累加而不是覆蓋。run_date 與 AutoGacha 一樣用 worker 的本地日期。寫不進去只記 log。
 */
async function logRun(run: {
  userId: string;
  hits: number;
  skillHits: number;
  costSpent: number;
}): Promise<void> {
  try {
    await AutoWorldBossJobLog.addRun({ ...run, runDate: moment().format("YYYY-MM-DD") });
  } catch (error) {
    DefaultLogger.error(
      `[AutoWorldBossAttack] log write failed for ${run.userId}: ${messageOf(error)}`
    );
  }
}
