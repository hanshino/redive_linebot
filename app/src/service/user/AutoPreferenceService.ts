import * as AutoGachaJobLog from "../../model/gacha/AutoGachaJobLog";
import * as AutoWorldBossJobLog from "../../model/worldboss/AutoWorldBossJobLog";
import * as JankenAutoFateLog from "../../model/janken/JankenAutoFateLog";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import type {
  AutoSettingsChanges,
  UserAutoPreferenceChanges,
  UserAutoPreferenceRow,
} from "../../model/user/UserAutoPreference";
import * as UserModel from "../../model/user/User";
import * as GachaBanner from "../../model/gacha/GachaBanner";
import { transaction } from "../../model/queryBuilder";
import * as GachaService from "../gacha/GachaService";
import type { DailyQuota } from "../gacha/GachaService";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import * as SubscriptionService from "../subscription/SubscriptionService";
import * as WorldBossAttackService from "../worldboss/WorldBossAttackService";
import { DAILY_COST_LIMIT } from "../worldboss/worldBossConfig";

export type { AutoSettingsChanges };

export const AUTO_FLAGS = [
  "auto_daily_gacha",
  "auto_janken_fate",
  "auto_janken_fate_with_bet",
  "auto_world_boss",
] as const;
export type AutoFlag = (typeof AUTO_FLAGS)[number];

const GACHA_MODES = ["normal", "pickup", "ensure", "europe"] as const;
export type GachaMode = (typeof GACHA_MODES)[number];
const WORLD_BOSS_MODES = ["standard", "skill"] as const;
export type WorldBossMode = (typeof WORLD_BOSS_MODES)[number];

export type AutoPreference = Record<AutoFlag, 0 | 1> & {
  auto_daily_gacha_mode: GachaMode;
  auto_world_boss_mode: WorldBossMode;
};

/** Which flags the player's subscription lets them switch on. */
export type Entitlements = Record<AutoFlag, boolean>;

interface GachaContext {
  stone_balance: number;
  daily_quota: DailyQuota;
  costs: Record<GachaMode, number>;
  europe_banner_active: boolean;
}

interface WorldBossContext {
  daily_cost_limit: number;
  standard_cost: number;
  skill_cost: number;
  skill_name: string;
}

export type AutoSettings = AutoPreference & {
  entitlements: Entitlements;
  gacha_context: GachaContext;
  world_boss_context: WorldBossContext | null;
};

export type SaveSettingsResult =
  { saved: true; settings: AutoSettings } | { saved: false; missingEntitlement: AutoFlag };

export function isGachaMode(value: unknown): value is GachaMode {
  return GACHA_MODES.some(mode => mode === value);
}

export function isWorldBossMode(value: unknown): value is WorldBossMode {
  return WORLD_BOSS_MODES.some(mode => mode === value);
}

async function loadEntitlements(userId: string): Promise<Entitlements> {
  const [autoDailyGacha, autoJankenFate, autoWorldBoss] = await Promise.all([
    SubscriptionService.hasEffect(userId, "auto_daily_gacha"),
    SubscriptionService.hasEffect(userId, "auto_janken_fate"),
    SubscriptionService.hasEffect(userId, "auto_world_boss"),
  ]);
  return {
    auto_daily_gacha: autoDailyGacha,
    auto_janken_fate: autoJankenFate,
    // A sub-option of the same feature, so the same effect gates it.
    auto_janken_fate_with_bet: autoJankenFate,
    auto_world_boss: autoWorldBoss,
  };
}

/**
 * auto_world_boss 預設開啟：沒有 user_auto_preference 列，或該列是在本功能上線前建立
 * （沒填過 auto_world_boss，DB 端已用欄位 DEFAULT 1 補上，見 migration
 * 20260923132724_add_auto_world_boss.js），一律視為已啟用。因此這裡刻意用
 * `auto_world_boss === 0` 當唯一的「關閉」條件，而不是像其它旗標那樣用
 * `=== 1` 當唯一的「開啟」條件 —— 兩者在語意上互為反相，此欄位的預設方向不同。
 */
async function loadPreference(userId: string): Promise<AutoPreference> {
  const row = await UserAutoPreference.findByUserId(userId);
  const gachaMode = row?.auto_daily_gacha_mode;
  const worldBossMode = row?.auto_world_boss_mode;
  return {
    auto_daily_gacha: row?.auto_daily_gacha === 1 ? 1 : 0,
    auto_daily_gacha_mode: isGachaMode(gachaMode) ? gachaMode : "normal",
    auto_janken_fate: row?.auto_janken_fate === 1 ? 1 : 0,
    auto_janken_fate_with_bet: row?.auto_janken_fate_with_bet === 1 ? 1 : 0,
    auto_world_boss: row?.auto_world_boss === 0 ? 0 : 1,
    auto_world_boss_mode: isWorldBossMode(worldBossMode) ? worldBossMode : "standard",
  };
}

/**
 * 前端 AutoSettings 需要用來估算「依目前模式與配額，今晚大概會花多少女神石」。
 * 一併回傳歐洲活動是否進行中 — 無活動時前端要把 europe 選項灰階。
 */
async function loadGachaContext(userId: string): Promise<GachaContext> {
  const [stoneBalance, quota, europeBanners] = await Promise.all([
    StoneLedgerService.getBalance(userId),
    GachaService.getRemainingDailyQuota(userId),
    GachaBanner.getActiveBannersWithCharacters({ type: "europe" }),
  ]);
  const activeEuropeBanner = europeBanners[0] ?? null;
  return {
    stone_balance: stoneBalance,
    daily_quota: quota,
    costs: {
      normal: 0,
      pickup: GachaService.resolveCost(true, false, false, null).amount,
      ensure: GachaService.resolveCost(false, true, false, null).amount,
      europe: GachaService.resolveCost(false, false, true, activeEuropeBanner).amount,
    },
    europe_banner_active: activeEuropeBanner !== null,
  };
}

/**
 * 前端 AutoSettings 的世界王攻擊方式選單要顯示「這位玩家」standard/skill 每次實際消耗
 * 的額度與技能名稱，數字必須跟實際攻擊扣的一致，所以直接讀
 * WorldBossAttackService.getLoadout，不在這裡另外算一份。
 * 純唯讀展示用途，失敗時整段 context 直接視為不可用（null）。
 */
async function loadWorldBossContext(userId: string): Promise<WorldBossContext | null> {
  try {
    const { costs } = await WorldBossAttackService.getLoadout(userId);
    return {
      daily_cost_limit: DAILY_COST_LIMIT,
      standard_cost: costs.standardCost,
      skill_cost: costs.skillCost,
      skill_name: costs.skillName,
    };
  } catch {
    return null;
  }
}

async function loadSettings(
  userId: string,
  entitlementsOf: Entitlements | Promise<Entitlements>
): Promise<AutoSettings> {
  const [preference, entitlements, gachaContext, worldBossContext] = await Promise.all([
    loadPreference(userId),
    entitlementsOf,
    loadGachaContext(userId),
    loadWorldBossContext(userId),
  ]);
  return {
    ...preference,
    entitlements,
    gacha_context: gachaContext,
    world_boss_context: worldBossContext,
  };
}

/** Everything the /auto/settings page shows. */
export async function getSettings(userId: string): Promise<AutoSettings> {
  return await loadSettings(userId, loadEntitlements(userId));
}

/** Saves the settings `changes` names. Switching a flag on takes the subscription that grants it. */
export async function saveSettings(
  userId: string,
  changes: AutoSettingsChanges
): Promise<SaveSettingsResult> {
  const entitlements = await loadEntitlements(userId);
  const missing = AUTO_FLAGS.find(flag => changes[flag] === 1 && !entitlements[flag]);
  if (missing !== undefined) return { saved: false, missingEntitlement: missing };

  await UserAutoPreference.upsertSettings(userId, changes);
  return { saved: true, settings: await loadSettings(userId, entitlements) };
}

/** The two consents to the daily auto-match: taking part, and betting in it. */
export type MatchKind = "match" | "match_bet";

export interface MatchPreference {
  preference: MatchKind;
  eligible: boolean;
  enabled: boolean;
  effective: boolean;
  generation: number;
  /** match_bet only */
  cap?: number;
}

export type SaveMatchResult =
  | { saved: true; preference: MatchPreference }
  | { saved: false; reason: "user_not_found" | "subscription_required" };

const MATCH_COLUMNS = {
  match: { enabled: "auto_match_enabled", generation: "auto_match_generation" },
  match_bet: { enabled: "auto_match_bet_enabled", generation: "auto_match_bet_generation" },
} as const;

function matchView(
  kind: MatchKind,
  row: UserAutoPreferenceRow | undefined,
  eligible: boolean
): MatchPreference {
  const columns = MATCH_COLUMNS[kind];
  const enabled = row?.[columns.enabled] === 1;
  return {
    preference: kind,
    eligible,
    enabled,
    effective: eligible && enabled,
    generation: row?.[columns.generation] ?? 0,
    ...(kind === "match_bet" ? { cap: row?.auto_match_bet_cap ?? 0 } : {}),
  };
}

export async function getMatchPreference(
  kind: MatchKind,
  userId: string
): Promise<MatchPreference> {
  const now = new Date();
  const [row, subscriptions] = await Promise.all([
    UserAutoPreference.findByUserId(userId),
    SubscribeUser.findAllByUser(userId),
  ]);
  return matchView(kind, row, SubscribeUser.hasActiveAutoMatchAt(subscriptions, now));
}

/**
 * Saves one consent. Lock order is that of the redemption (SubscribeCardExchangeService):
 * user → subscriptions → preference. Switching on (off → on) starts a new generation.
 * @param cap only for match_bet; undefined keeps the stored one
 */
export async function saveMatchPreference(
  kind: MatchKind,
  userId: string,
  { enabled, cap }: { enabled: boolean; cap?: number | undefined }
): Promise<SaveMatchResult> {
  return await transaction<SaveMatchResult>(async trx => {
    if (!(await UserModel.lockByPlatformId(userId, trx))) {
      return { saved: false, reason: "user_not_found" };
    }
    const now = new Date();
    const subscriptions = await SubscribeUser.lockAllByUser(userId, trx);
    const eligible = SubscribeUser.hasActiveAutoMatchAt(subscriptions, now);
    const current = await UserAutoPreference.lockByUserId(userId, trx);
    if (enabled && !eligible) return { saved: false, reason: "subscription_required" };

    const columns = MATCH_COLUMNS[kind];
    const switchedOn = enabled && current?.[columns.enabled] !== 1;
    const changes: UserAutoPreferenceChanges = {};
    changes[columns.enabled] = enabled ? 1 : 0;
    changes[columns.generation] = (current?.[columns.generation] ?? 0) + (switchedOn ? 1 : 0);
    if (kind === "match_bet" && cap !== undefined) changes.auto_match_bet_cap = cap;

    if (current) {
      await UserAutoPreference.updateByUserId(userId, changes, trx);
    } else {
      await UserAutoPreference.create({ ...changes, user_id: userId }, trx);
    }
    const saved = await UserAutoPreference.findByUserId(userId, trx);
    return { saved: true, preference: matchView(kind, saved, eligible) };
  });
}

export interface HistoryItem {
  type: "gacha" | "janken" | "worldboss";
  occurred_at: Date;
  status: string;
  summary: Record<string, unknown>;
}

function parseJsonSafe(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function gachaHistory(userId: string, limit: number): Promise<HistoryItem[]> {
  const rows = await AutoGachaJobLog.listRecentByUser(userId, limit);
  return rows.map(row => ({
    type: "gacha",
    occurred_at: row.created_at,
    status: row.status,
    summary: {
      run_date: row.run_date,
      pulls_made: row.pulls_made,
      reward_summary: parseJsonSafe(row.reward_summary),
      error: row.error,
      duration_ms: row.duration_ms,
    },
  }));
}

async function jankenHistory(userId: string, limit: number): Promise<HistoryItem[]> {
  const rows = await JankenAutoFateLog.listRecentByUser(userId, limit);
  return rows.map(row => ({
    type: "janken",
    occurred_at: row.submitted_at,
    status: "submitted",
    summary: { match_id: row.match_id, role: row.role, choice: row.choice },
  }));
}

async function worldBossHistory(userId: string, limit: number): Promise<HistoryItem[]> {
  const rows = await AutoWorldBossJobLog.listRecentByUser(userId, limit);
  return rows.map(row => ({
    type: "worldboss",
    occurred_at: row.created_at,
    status: "success",
    summary: {
      run_date: row.run_date,
      hits: row.hits,
      skill_hits: row.skill_hits,
      cost_spent: row.cost_spent,
    },
  }));
}

/**
 * What the bot did for the player on its own, newest first.
 * @param type gacha / janken / worldboss, or all; anything else has no history
 */
export async function getHistory(
  userId: string,
  { type, limit }: { type: string; limit: number }
): Promise<HistoryItem[]> {
  const items: HistoryItem[] = [];
  if (type === "all" || type === "gacha") items.push(...(await gachaHistory(userId, limit)));
  if (type === "all" || type === "janken") items.push(...(await jankenHistory(userId, limit)));
  if (type === "all" || type === "worldboss") {
    items.push(...(await worldBossHistory(userId, limit)));
  }
  const timeOf = (item: HistoryItem): number => new Date(item.occurred_at).getTime();
  return items.sort((a, b) => timeOf(b) - timeOf(a)).slice(0, limit);
}
