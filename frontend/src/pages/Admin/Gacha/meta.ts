import type { PoolCharacter } from "../types";

export const STAR: Record<number, { short: string; cls: string }> = {
  3: { short: "SSR", cls: "text-rarity-2" },
  2: { short: "SR", cls: "text-rarity-1" },
  1: { short: "R", cls: "text-rarity-0" },
};

export const starOf = (c: { star: number | string }) => Number(c.star) || 1;

/** 卡池的機率欄位是字串，可能帶 % */
export const rateOf = (c: { rate: number | string }) =>
  parseFloat(String(c.rate ?? "0").replace("%", "")) || 0;

export const inPrincessPool = (c: PoolCharacter) => String(c.isPrincess) === "1";

/** 最多 3 位小數、去掉尾端 0 */
export const pct = (n: number) => `${Number(n.toFixed(3))}%`;
