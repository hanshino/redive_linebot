import config from "config";

/** The `minigame.race` section of config/default.json. */
export interface RaceConfig {
  trackLength: number;
  runnerCount: number;
  bettingDurationMinutes: number;
  advanceIntervalMinutes: number;
  stamina: { initial: number; minCost: number; maxCost: number; recovery: number };
  /** `guaranteedMin`: what even an exhausted runner can still crawl; 0 turns it off. */
  movement: { baseMin: number; baseMax: number; guaranteedMin: number };
  event: { triggerChance: number };
  bet: { minAmount: number; maxAmount: number; feeRate: number };
  /** `startHours`: the hours of the day a new race may open in. */
  schedule: { startHours: number[] };
}

export const raceConfig = config.get<RaceConfig>("minigame.race");
