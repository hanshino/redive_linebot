import type { WorldBossRound } from "@/types/api";

// 世界王用到的小工具：BIGINT 字串的格式化、血量百分比、職業、錯誤文案。

/** 十進位字串（可能超過 2^53）加千分位，不經過 Number。 */
export function fmt(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "0";
  const s = String(value);
  if (!/^\d+$/.test(s)) return s;
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 剩餘血量百分比（0–100，一位小數），用 BigInt 算 */
export function hpPercent(round: Pick<WorldBossRound, "current_hp" | "max_hp">) {
  try {
    const max = BigInt(round.max_hp);
    if (max <= 0n) return 0;
    return Number((BigInt(round.current_hp) * 1000n) / max) / 10;
  } catch {
    return 0;
  }
}

export const isCleared = (r: WorldBossRound) => Boolean(r.cleared_at) || r.current_hp === "0";

/** 職業名＋攻擊後留下的效果（後端 WorldBossRoundEffect.EFFECT_BY_JOB） */
export const JOBS: Record<string, { name: string; leaves: string | null }> = {
  adventurer: { name: "冒險者", leaves: "出手後留下鼓舞旗，下一位接到的人和你都加分" },
  swordman: { name: "劍士", leaves: null },
  mage: { name: "法師", leaves: "出手後留下封印，下一位出手時引爆多打一段傷害，你也拿分" },
  thief: { name: "盜賊", leaves: null },
};

export const EFFECT_NAME = { banner: "鼓舞旗", seal: "封印" } as const;

export const ATTACK_ERRORS: Record<string, string> = {
  ATTACK_COOLDOWN: "出手太快了，等幾秒再來",
  DAILY_LIMIT_EXCEEDED: "今天的體力用完了，明天再來",
  ROUND_CLEARED: "這隻王剛被擊破，戰況已更新",
  ROUND_STALE: "這一輪已經結束，戰況已更新",
  SEASON_ENDED: "賽季已經結束",
  NO_ACTIVE_SEASON: "目前沒有進行中的賽季",
  NO_ACTIVE_ROUND: "目前沒有可以打的王",
};

/** 結束時間 → 「還剩 2 天 5 小時」 */
export function timeLeft(endIso: string, now: number) {
  const ms = new Date(endIso).getTime() - now;
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "已結束";
  const h = Math.floor(ms / 3_600_000);
  if (h >= 24) return `還剩 ${Math.floor(h / 24)} 天 ${h % 24} 小時`;
  if (h >= 1) return `還剩 ${h} 小時`;
  return `還剩 ${Math.max(1, Math.ceil(ms / 60_000))} 分鐘`;
}

/** 名次落在哪一段獎勵 */
export function tierOf<T extends { minRank: number; maxRank: number }>(tiers: T[], rank: number) {
  return tiers.find(t => rank >= t.minRank && rank <= t.maxRank) ?? null;
}

export const rankLabel = (t: { minRank: number; maxRank: number }) =>
  t.minRank === t.maxRank ? `第 ${t.minRank} 名` : `第 ${t.minRank}–${t.maxRank} 名`;
