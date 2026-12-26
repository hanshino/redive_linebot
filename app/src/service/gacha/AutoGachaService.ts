import config from "config";
import moment from "moment";
import * as AutoGachaJobLog from "../../model/gacha/AutoGachaJobLog";
import type { AutoGachaRun } from "../../model/gacha/AutoGachaJobLog";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import * as GachaBanner from "../../model/gacha/GachaBanner";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import * as GachaService from "./GachaService";
import type { DailyDrawResult, DailyQuota, DrawOptions, RareCount } from "./GachaService";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import * as SubscriptionService from "../subscription/SubscriptionService";

const MODES = ["normal", "pickup", "ensure", "europe"] as const;
export type DrawMode = (typeof MODES)[number];

const DEFAULT_CONCURRENCY = 8;

export interface AutoGachaTarget {
  user_id: string;
  auto_daily_gacha_mode?: string | null;
}

export interface BatchCounters {
  success: number;
  failed: number;
  skipped: number;
}

type EuropeBanner = { cost: number | null } | null;

interface BatchContext {
  activeEuropeBanner?: EuropeBanner;
}

type FallbackReason = "europe_unavailable" | "insufficient_stone";
type ModeBreakdown = Record<DrawMode, number>;

interface ModeMeta {
  modeRequested: DrawMode;
  breakdown: ModeBreakdown;
  fallbackReason: FallbackReason | null;
}

interface Aggregate {
  pulls: number;
  rareCount: RareCount;
  newCharactersCount: number;
  godStoneCost: number;
  repeatReward: number;
}

export interface RewardSummary extends Omit<Aggregate, "pulls"> {
  rounds: number;
  quota_total: number;
  mode_requested?: DrawMode;
  mode_breakdown?: ModeBreakdown;
  fallback_reason?: FallbackReason | null;
}

type RunOutcome = Pick<AutoGachaRun, "status" | "pullsMade" | "error" | "rewardSummary">;

function concurrencyLimit(): number {
  const limit = config.get<unknown>("autoGacha.concurrency");
  return typeof limit === "number" && limit > 0 ? limit : DEFAULT_CONCURRENCY;
}

/** 每晚代抽：替所有符合資格的訂閱者把今天剩餘的額度抽完。 */
export async function runNightlyDraws(): Promise<void> {
  const concurrency = concurrencyLimit();
  const runDate = moment().format("YYYY-MM-DD");
  const start = Date.now();

  const targets = await loadTargets();
  DefaultLogger.info(`cron.auto_gacha.start target_count=${String(targets.length)}`);

  // Fetch once per batch — banner state is stable across a run, so per-user
  // re-fetches would be pure overhead.
  const europeBanners = await GachaBanner.getActiveBannersWithCharacters({ type: "europe" });
  const context = { activeEuropeBanner: europeBanners[0] ?? null };

  const counters: BatchCounters = { success: 0, failed: 0, skipped: 0 };
  await runBatched(targets, concurrency, target => drawForUser(target, runDate, counters, context));

  const durationMs = Date.now() - start;
  DefaultLogger.info(
    [
      "cron.auto_gacha.complete",
      `duration_ms=${String(durationMs)}`,
      `target_count=${String(targets.length)}`,
      `success=${String(counters.success)}`,
      `failed=${String(counters.failed)}`,
      `skipped=${String(counters.skipped)}`,
    ].join(" ")
  );
}

/**
 * 找出今晚代抽的目標使用者：有效訂閱 + 卡包含 auto_daily_gacha effect +
 * user_auto_preference.auto_daily_gacha=1 + 今日尚未抽過。
 * 一併帶出 auto_daily_gacha_mode 供 drawForUser 使用。
 */
export async function loadTargets(): Promise<AutoGachaTarget[]> {
  const entitled = await SubscriptionService.listUserIdsWithEffect("auto_daily_gacha");
  return await UserAutoPreference.listAutoGachaTargets(entitled, {
    start: moment().startOf("day").toDate(),
    end: moment().endOf("day").toDate(),
  });
}

export function costForMode(mode: DrawMode, activeEuropeBanner: EuropeBanner): number {
  return GachaService.resolveCost(
    mode === "pickup",
    mode === "ensure",
    mode === "europe",
    activeEuropeBanner
  ).amount;
}

export function optsForMode(mode: DrawMode): DrawOptions {
  switch (mode) {
    case "pickup":
      return { pickup: true };
    case "ensure":
      return { ensure: true };
    case "europe":
      return { europe: true };
    case "normal":
      return {};
  }
}

function normalizeMode(raw: string | null | undefined): DrawMode {
  return MODES.find(mode => mode === raw) ?? "normal";
}

/**
 * One draw in the preferred mode. The draw action decides whether the player can pay; when
 * they cannot, this round is redone as a free draw (the auto-gacha fallback rule).
 */
async function drawRound(
  userId: string,
  mode: DrawMode
): Promise<{ mode: DrawMode; fellBack: boolean; result: DailyDrawResult }> {
  try {
    const result = await GachaService.runDailyDraw(userId, optsForMode(mode));
    return { mode, fellBack: false, result };
  } catch (err) {
    if (!(err instanceof StoneLedgerService.InsufficientStoneError) || mode === "normal") throw err;
    const result = await GachaService.runDailyDraw(userId, optsForMode("normal"));
    return { mode: "normal", fellBack: true, result };
  }
}

/** 替一位玩家抽完今天剩餘的額度，並記錄結果。 */
export async function drawForUser(
  target: AutoGachaTarget,
  runDate: string,
  counters: BatchCounters,
  context: BatchContext = {}
): Promise<void> {
  const userId = target.user_id;
  const startedAt = Date.now();

  let outcome: RunOutcome;
  try {
    outcome = await drawRemaining(target, context.activeEuropeBanner ?? null);
  } catch (err) {
    const { message } = errorInfo(err);
    const text = message === undefined || message === "" ? String(err) : message;
    const error = text.slice(0, 255);
    DefaultLogger.error(`[AutoGacha] draw failed for ${userId}: ${error}`);
    outcome = { status: "failed", pullsMade: 0, error, rewardSummary: null };
  }

  counters[outcome.status] += 1;
  const durationMs = Date.now() - startedAt;
  await AutoGachaJobLog.upsert({
    userId,
    runDate,
    ...outcome,
    durationMs: durationMs === 0 ? null : durationMs,
  });
}

const skipped = (error: string): RunOutcome => ({
  status: "skipped",
  pullsMade: 0,
  error,
  rewardSummary: null,
});

async function drawRemaining(
  target: AutoGachaTarget,
  activeEuropeBanner: EuropeBanner
): Promise<RunOutcome> {
  const userId = target.user_id;
  const requestedMode = normalizeMode(target.auto_daily_gacha_mode);

  // europe is period-limited: without an active europe banner, degrade the
  // whole day to normal (matches controller-level behaviour for /歐洲抽).
  const europeUnavailable = requestedMode === "europe" && !activeEuropeBanner;
  const workingMode = europeUnavailable ? "normal" : requestedMode;
  let fallbackReason: FallbackReason | null = europeUnavailable ? "europe_unavailable" : null;

  const stillActive = await SubscriptionService.hasEffect(userId, "auto_daily_gacha");
  if (!stillActive) return skipped("subscription_expired_between_load_and_draw");

  const quota = await GachaService.getRemainingDailyQuota(userId);
  if (quota.remaining === 0) return skipped("already_pulled");

  const aggregated = emptyAggregate();
  const breakdown: ModeBreakdown = { normal: 0, pickup: 0, ensure: 0, europe: 0 };

  for (let i = 0; i < quota.remaining; i++) {
    try {
      const round = await drawRound(userId, workingMode);
      if (round.fellBack) fallbackReason ??= "insufficient_stone";
      accumulate(aggregated, round.result);
      breakdown[round.mode]++;
    } catch (err) {
      // A manual /抽 took the remaining quota while this loop was running: stop quietly.
      if (err instanceof GachaService.DailyQuotaExhaustedError) break;
      throw err;
    }
  }

  if (aggregated.pulls === 0) return skipped("already_pulled");

  return {
    status: "success",
    pullsMade: aggregated.pulls,
    error: null,
    rewardSummary: summarizeAggregate(aggregated, quota, {
      modeRequested: requestedMode,
      breakdown,
      fallbackReason,
    }),
  };
}

function emptyAggregate(): Aggregate {
  return { pulls: 0, rareCount: {}, newCharactersCount: 0, godStoneCost: 0, repeatReward: 0 };
}

function accumulate(agg: Aggregate, result: Partial<DailyDrawResult>): void {
  agg.pulls += result.rewards?.length ?? 0;
  agg.newCharactersCount += result.newCharacters?.length ?? 0;
  agg.godStoneCost += result.godStoneCost ?? 0;
  agg.repeatReward += result.repeatReward ?? 0;
  for (const [star, count] of Object.entries(result.rareCount ?? {})) {
    if (count > 0) agg.rareCount[star] = (agg.rareCount[star] ?? 0) + count;
  }
}

function summarizeAggregate(
  { rareCount, newCharactersCount, godStoneCost, repeatReward }: Aggregate,
  quota: Pick<DailyQuota, "total" | "remaining">,
  mode?: ModeMeta
): RewardSummary {
  return {
    rareCount,
    newCharactersCount,
    godStoneCost,
    repeatReward,
    rounds: quota.remaining,
    quota_total: quota.total,
    ...(mode && {
      mode_requested: mode.modeRequested,
      mode_breakdown: mode.breakdown,
      fallback_reason: mode.fallbackReason,
    }),
  };
}

export function summarizeRewards(result: Partial<DailyDrawResult>): RewardSummary {
  const agg = emptyAggregate();
  accumulate(agg, result);
  return summarizeAggregate(agg, { total: 1, remaining: 1 });
}

/** Runs `worker` over the items, `limit` at a time. A failing item does not stop the others. */
export async function runBatched<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<unknown>
): Promise<void> {
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    await Promise.allSettled(chunk.map(item => worker(item)));
  }
}
