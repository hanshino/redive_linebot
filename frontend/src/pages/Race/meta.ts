import type { RaceBetHistoryItem, RaceOdds, RaceRunner } from "@/types/api";

export const stones = (n: number) => `◆${n.toLocaleString()}`;

/** 每位角色身上的押注總額 */
export function pools(odds: RaceOdds[]) {
  const by = new Map<number, number>();
  for (const o of odds) by.set(o.runnerId, Number(o.pool) || 0);
  const total = [...by.values()].reduce((s, n) => s + n, 0);
  return { by, total };
}

/** 押中的話每 1 顆拿回幾顆（已扣抽成）；沒人押的角色沒有賠率 */
export function payoutRate(total: number, pool: number, feeRate: number) {
  return pool > 0 ? (total * (1 - feeRate)) / pool : null;
}

export const rateLabel = (r: number) => `×${r >= 10 ? Math.floor(r) : r.toFixed(1)}`;

/** 名次：冠軍第一，其餘照位置、體力、跑道 */
export function standings(runners: RaceRunner[], winnerId: number | null) {
  return [...runners].sort(
    (a, b) =>
      Number(b.id === winnerId) - Number(a.id === winnerId) ||
      b.position - a.position ||
      b.stamina - a.stamina ||
      a.lane - b.lane
  );
}

/** 截止倒數：超過一小時講天／小時，一小時內講分秒 */
export function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} 天 ${h} 小時`;
  if (h > 0) return `${h} 小時 ${m} 分`;
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export type Outcome = "pending" | "won" | "refund" | "lost";

export interface RaceTicket {
  raceId: number;
  picks: { name: string; amount: number }[];
  staked: number;
  back: number;
  outcome: Outcome;
}

/** 下注紀錄依場次合併：一屆一張票 */
export function tickets(bets: RaceBetHistoryItem[]): RaceTicket[] {
  const byRace = new Map<number, RaceBetHistoryItem[]>();
  for (const b of bets) byRace.set(b.race_id, [...(byRace.get(b.race_id) ?? []), b]);
  return [...byRace.entries()].map(([raceId, list]) => {
    const picks = new Map<string, number>();
    for (const b of list)
      picks.set(b.character_name, (picks.get(b.character_name) ?? 0) + b.amount);
    const staked = list.reduce((s, b) => s + b.amount, 0);
    const back = list.reduce((s, b) => s + (b.payout ?? 0), 0);
    const settled = list[0].race_status === "finished" && list.every(b => b.payout !== null);
    const outcome: Outcome = !settled
      ? "pending"
      : list.some(b => b.runner_id === b.winner_runner_id)
        ? "won"
        : back === staked
          ? "refund"
          : "lost";
    return {
      raceId,
      picks: [...picks].map(([name, amount]) => ({ name, amount })),
      staked,
      back,
      outcome,
    };
  });
}
