// pipeline.ts — XP batch orchestrator
//
// Only the user-row read/modify/write is transactional; the rest is sequential.
// The batch is popped from Redis exactly once, so re-running doesn't happen unless
// the process crashes mid-batch — acceptable for v1 (eventual-consistency trade-off).

import config from "config";
import { LV_MAX_TOTAL_EXP as LEVEL_CAP_EXP } from "../../../../seeds/ChatExpUnitSeeder";
import * as ChatExpDaily from "../../../model/chatlevel/ChatExpDaily";
import * as ChatExpEvent from "../../../model/chatlevel/ChatExpEvent";
import type { NewChatExpEvent } from "../../../model/chatlevel/ChatExpEvent";
import * as ChatExpUnit from "../../../model/chatlevel/ChatExpUnit";
import type { ChatExpUnitRow } from "../../../model/chatlevel/ChatExpUnit";
import * as ChatUserData from "../../../model/chatlevel/ChatUserData";
import type { ChatUserDataChanges } from "../../../model/chatlevel/ChatUserData";
import { transaction, type Transaction } from "../../../model/queryBuilder";
import { todayUtc8 } from "../../../util/date";
import { DefaultLogger } from "../../../util/logger";
import { redis } from "../../../util/redis";
import { redisKeys } from "../../../util/redisKeys";
import * as chatUserState from "../chatUserState";
import type { ChatUserState } from "../chatUserState";
import * as ChatWeatherService from "../ChatWeatherService";
import type { DailyWeather } from "../ChatWeatherService";
import * as PrestigeService from "../PrestigeService";
import * as StoneLedgerService from "../../stone/StoneLedgerService";
import { computeCatchupMult, type CatchupConfig } from "./catchupMult";
import { computeEventXp } from "./computeEventXp";
import * as LevelMilestones from "./levelMilestones";
import type { LevelChange } from "./levelMilestones";
import { divertsToStones, resolveEffectiveEffects, type WeatherEffects } from "./weatherEffects";

/** One group message, as bin/EventDequeue queued it. */
export interface ChatEvent {
  userId: string;
  groupId: string;
  /** ms since the epoch */
  ts: number;
  /** null for the first message, or after a silence longer than the marker lives */
  timeSinceLastMsg: number | null;
  groupCount: number;
}

interface BatchContext {
  base: number;
  expUnitRows: ChatExpUnitRow[];
  /** YYYY-MM-DD */
  today: string;
  weather: DailyWeather | null;
}

type EventRecord = Omit<NewChatExpEvent, "ts" | "weather_effects"> & {
  ts: Date;
  weather_effects: WeatherEffects | null;
};

interface UserBatch {
  today: string;
  expUnitRows: ChatExpUnitRow[];
  rawDelta: number;
  effectiveDelta: number;
  alchemyDelta: number;
  alchemyRate: number;
  alchemyDailyCap: unknown;
  prevAlchemyExp: number;
  msgCount: number;
  protectedCount: number;
  eventRecords: EventRecord[];
}

interface BatchResult extends LevelChange {
  prevExp: number;
  newExp: number;
  mintedStones: number;
}

/** The catch-up settings; null, which switches it off, when the section is missing or unreadable. */
function readCatchupConfig(): CatchupConfig | null {
  let section: unknown;
  try {
    section = config.get<unknown>("chat_level.exp.catchup");
  } catch {
    return null;
  }
  if (typeof section !== "object" || section === null) return null;
  const fields: Record<string, unknown> = { ...section };
  const { targetRate, maxBoost, graceDays, floor } = fields;
  if (
    typeof targetRate !== "number" ||
    typeof maxBoost !== "number" ||
    typeof graceDays !== "number" ||
    typeof floor !== "number"
  ) {
    return null;
  }
  const enabled = fields["enabled"] !== false;
  return { enabled, targetRate, maxBoost, graceDays, floor, lvMaxExp: LEVEL_CAP_EXP };
}

const CATCHUP_CFG = readCatchupConfig();

async function getBaseXp(): Promise<number> {
  const redisRate = await redis.get(redisKeys.chatExpRate);
  if (redisRate !== null) {
    const n = Number(redisRate);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const rate = config.get<unknown>("chat_level.exp.rate.default");
  if (typeof rate !== "number") {
    throw new TypeError("config chat_level.exp.rate.default must be a number");
  }
  return rate;
}

export async function processBatch(events: readonly ChatEvent[]): Promise<void> {
  if (events.length === 0) return;

  const today = todayUtc8();
  const [base, expUnitRows, weather] = await Promise.all([
    getBaseXp(),
    ChatExpUnit.all(),
    ChatWeatherService.getWeatherForDate(today),
  ]);

  const byUser = Map.groupBy(events, ev => ev.userId);
  for (const [userId, userEvents] of byUser) {
    userEvents.sort((a, b) => a.ts - b.ts);
    await processUserEvents(userId, userEvents, { base, expUnitRows, today, weather });
  }
}

async function processUserEvents(
  userId: string,
  events: ChatEvent[],
  ctx: BatchContext
): Promise<void> {
  const [state, dailyRow, protection] = await Promise.all([
    chatUserState.load(userId),
    ChatExpDaily.findByUserDate(userId, ctx.today),
    ctx.weather ? ChatWeatherService.getUserProtection(userId, ctx.today) : null,
  ]);
  const dailyRawBefore = dailyRow?.raw_exp ?? 0;
  // Silent catch-up: a per-account scalar (slowly varying), computed once per
  // batch. 1.0 for on-track players and whales, so it changes nothing for them.
  const catchupMult = computeCatchupMult(state, CATCHUP_CFG, Date.now());

  let rawDelta = 0;
  let effectiveDelta = 0;
  let alchemyDelta = 0;
  let msgCount = 0;
  let protectedCount = 0;
  const eventRecords: EventRecord[] = [];

  for (const event of events) {
    const { effects: wEffects, protected: wProtected } = resolveEffectiveEffects(
      ctx.weather,
      protection,
      event.ts
    );

    const {
      raw,
      effectiveInt,
      cooldownRate,
      groupBonus,
      blessing1Mult,
      honeymoonMult,
      diminishFactor,
      trialMult,
      permanentMult,
    } = computeEventXp({
      event,
      state,
      base: ctx.base,
      effects: wEffects,
      dailyRawBefore,
      rawDeltaSoFar: rawDelta,
      catchupMult,
    });

    rawDelta += raw;
    // Alchemy weather diverts this event's effective exp into god stones instead
    // of level progress. Resolved per-event: a protected event has no effects, so
    // it falls through to the normal exp path even on an alchemy day.
    if (divertsToStones(wEffects)) {
      alchemyDelta += effectiveInt;
    } else {
      effectiveDelta += effectiveInt;
    }
    msgCount += 1;
    if (wProtected) protectedCount += 1;

    eventRecords.push({
      user_id: userId,
      group_id: event.groupId,
      ts: new Date(event.ts),
      raw_exp: raw,
      effective_exp: effectiveInt,
      cooldown_rate: cooldownRate,
      group_bonus: groupBonus,
      base_xp: ctx.base,
      blessing1_mult: blessing1Mult,
      honeymoon_mult: honeymoonMult,
      diminish_factor: diminishFactor,
      trial_mult: trialMult,
      permanent_mult: permanentMult,
      weather_key: ctx.weather ? ctx.weather.weather_key : null,
      weather_effects: ctx.weather ? wEffects : null,
      weather_protected: wProtected,
      modifiers: {
        honeymoon: state.prestige_count === 0,
        active_trial_id: state.active_trial_id,
        active_trial_star: state.active_trial_star,
        blessings: state.blessings,
        permanent_xp_multiplier: state.permanent_xp_multiplier,
        catchup_mult: catchupMult,
        // key/protected live in the dedicated weather_key/weather_protected
        // columns; modifiers only carries display fields with no column.
        weather: ctx.weather
          ? {
              name: ctx.weather.name,
              category: ctx.weather.category,
              effects: ctx.weather.effects,
              protection_type: ctx.weather.protection_type,
              protection_name: ctx.weather.protection_name,
            }
          : undefined,
      },
    });
  }

  const lastEvent = events.at(-1);
  if (!lastEvent) return;

  const result = await writeBatch(userId, state, {
    today: ctx.today,
    expUnitRows: ctx.expUnitRows,
    rawDelta,
    effectiveDelta,
    alchemyDelta,
    alchemyRate: Number(ctx.weather?.effects.exp_to_stone_rate ?? 0),
    alchemyDailyCap: ctx.weather?.effects.exp_to_stone_daily_cap,
    prevAlchemyExp: dailyRow?.alchemy_exp ?? 0,
    msgCount,
    protectedCount,
    eventRecords,
  });

  DefaultLogger.info(
    `[chatXp] user=${userId.slice(0, 8)} msgs=${String(msgCount)} raw=+${rawDelta.toFixed(1)} ` +
      `eff=+${String(effectiveDelta)} ` +
      `${String(result.prevLevel)}→${String(result.newLevel)} ` +
      `exp=${String(result.prevExp)}→${String(result.newExp)}` +
      (catchupMult > 1 ? ` catchup=×${catchupMult.toFixed(2)}` : "") +
      (alchemyDelta > 0
        ? ` alchemy=+${String(alchemyDelta)} stones=+${String(result.mintedStones)}`
        : "") +
      (result.hadActiveTrial ? ` trial+=${String(effectiveDelta + alchemyDelta)}` : "")
  );

  await onBatchWritten(userId, result, lastEvent.groupId);
}

interface LevelProgress {
  prestigeCount: number;
  prevExp: number;
  prevLevel: number;
  newExp: number;
  newLevel: number;
  activeTrialId: number | null;
}

/** Moves the player's row forward by the batch, under its lock. */
async function advanceLevel(
  userId: string,
  batch: UserBatch,
  trx: Transaction
): Promise<LevelProgress> {
  const existing = await ChatUserData.findByUserId(userId, trx);
  const prevExp = existing?.current_exp ?? 0;
  const prevLevel = existing?.current_level ?? 0;
  const prevTrialProgress = existing?.active_trial_exp_progress ?? 0;
  // Use the fresh DB row's active_trial_id (not the cached state's) as the
  // authority for the write phase. state.active_trial_id is a 10-min Redis
  // cache and M3 may end a trial between cache population and this batch;
  // writing against state would advance progress on an already-resolved trial.
  const activeTrialId = existing?.active_trial_id ?? null;
  // Alchemy exp never touches current_exp / current_level.
  const newExp = Math.min(LEVEL_CAP_EXP, prevExp + batch.effectiveDelta);
  const newLevel = ChatExpUnit.getLevelFromExp(newExp, batch.expUnitRows);

  const updates: ChatUserDataChanges = { current_exp: newExp, current_level: newLevel };
  if (
    existing &&
    existing.prestige_count >= PrestigeService.PRESTIGE_CAP &&
    existing.final_max_level_reached_at === null &&
    prevExp < LEVEL_CAP_EXP &&
    newExp === LEVEL_CAP_EXP
  ) {
    // Events are sorted by ts. Use the actual crossing event, not worker time
    // or batch end; alchemy earnings do not advance level EXP.
    let earned = prevExp;
    for (const rec of batch.eventRecords) {
      if (!divertsToStones(rec.weather_effects)) earned += rec.effective_exp;
      if (earned >= LEVEL_CAP_EXP) {
        updates.final_max_level_reached_at = rec.ts;
        break;
      }
    }
  }
  if (activeTrialId !== null) {
    // INVARIANT: trial progress advances by the FULL earned amount. Weather must
    // never eat trial progress — trials have a hard 60-day deadline.
    updates.active_trial_exp_progress =
      prevTrialProgress + batch.effectiveDelta + batch.alchemyDelta;
  }

  await ChatUserData.upsert(userId, updates, trx);
  return {
    prestigeCount: existing?.prestige_count ?? 0,
    prevExp,
    prevLevel,
    newExp,
    newLevel,
    activeTrialId,
  };
}

async function writeBatch(
  userId: string,
  state: ChatUserState,
  batch: UserBatch
): Promise<BatchResult> {
  const { alchemyDelta } = batch;
  const { prestigeCount, prevExp, prevLevel, newExp, newLevel, activeTrialId } = await transaction(
    trx => advanceLevel(userId, batch, trx)
  );

  await ChatExpDaily.upsertByUserDate({
    userId,
    date: batch.today,
    rawExp: batch.rawDelta,
    effectiveExp: batch.effectiveDelta,
    alchemyExp: alchemyDelta,
    msgCount: batch.msgCount,
    protectedCount: batch.protectedCount,
    honeymoonActive: state.prestige_count === 0,
    trialId: activeTrialId,
  });

  // Mint off the day-cumulative counter, so the remainder of every batch carries
  // into the next one instead of being floored away.
  // Counter is persisted (above) *before* the stones are credited: a crash in
  // between under-credits by at most one batch, which is the safe direction —
  // the reverse order would re-mint the same exp on the next batch.
  const { alchemyRate: rate, alchemyDailyCap: dailyCap } = batch;
  let mintedStones = 0;
  if (alchemyDelta > 0 && rate > 0) {
    const prevAlchemy = batch.prevAlchemyExp;
    const newAlchemy = prevAlchemy + alchemyDelta;
    if (typeof dailyCap === "number" && Number.isFinite(dailyCap) && dailyCap > 0) {
      const capExp = dailyCap * rate;
      const a = Math.min(prevAlchemy, capExp);
      const b = Math.min(newAlchemy, capExp);
      mintedStones = Math.floor(b / rate) - Math.floor(a / rate);
    } else {
      mintedStones = Math.floor(newAlchemy / rate) - Math.floor(prevAlchemy / rate);
    }
    if (mintedStones > 0) {
      await StoneLedgerService.grant({ userId, amount: mintedStones, kind: "alchemy_mist" });
    }
  }

  // insertEvent calls are sequential without a per-row try/catch: a failure
  // aborts the remaining events mid-loop (chat_user_data + chat_exp_daily
  // already written). This is part of the v1 no-transaction trade-off noted
  // at the top of the file; M3+ may revisit.
  for (const rec of batch.eventRecords) {
    await ChatExpEvent.insertEvent(rec);
  }

  return {
    prevLevel,
    newLevel,
    prevExp,
    newExp,
    mintedStones,
    hadActiveTrial: activeTrialId !== null,
    prestigeCount,
  };
}

async function onBatchWritten(
  userId: string,
  batchResult: LevelChange,
  groupId: string
): Promise<void> {
  if (batchResult.newLevel > batchResult.prevLevel) {
    DefaultLogger.info(
      `[chatXp] LEVEL UP user=${userId.slice(0, 8)} ` +
        `${String(batchResult.prevLevel)}→${String(batchResult.newLevel)}`
    );
  }
  if (batchResult.hadActiveTrial) {
    await PrestigeService.checkTrialCompletion(userId, groupId);
  }
  await LevelMilestones.announce(userId, batchResult, groupId);
}

/** For the tests. */
export { onBatchWritten as __onBatchWritten };
