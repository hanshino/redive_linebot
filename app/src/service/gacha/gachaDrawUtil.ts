import type { PoolCharacter } from "../../model/gacha/GachaPool";
import { secureRandom } from "../../util/random";

export interface PoolSummary {
  entries: number;
  total: number;
  /** The summed rate of each star. */
  byStar: { 1: number; 2: number; 3: number };
}

type Rated = Pick<PoolCharacter, "rate">;
type Starred = Pick<PoolCharacter, "star">;

function getTotalRate(gachaPool: readonly Rated[]): [max: number, scale: number] {
  const result = gachaPool
    .map(data => parseFloat(data.rate.replace("%", "")) || 0)
    .reduce((pre, curr) => pre + curr, 0);
  return [Math.round(result * 10000), 10000];
}

function genRandom(max: number, min: number, times: number): number[] {
  return Array.from({ length: times }, () => Math.round(secureRandom() * (max - min) + min));
}

/** Draws `times` characters, each with a chance of its rate over the pool's total. */
export function play<T extends Rated>(gachaPool: readonly T[], times = 1): T[] {
  const [max, scale] = getTotalRate(gachaPool);
  const numbers = genRandom(max, 1, times).sort((a, b) => a - b);

  let stack = 0;
  let anchor = 0;
  const rewards: T[] = [];

  for (const data of gachaPool) {
    let next = numbers[anchor];
    if (next === undefined) break;
    const top = Math.floor(Number(data.rate.replace(/[^\d.]+/, "")) * scale);

    while (next !== undefined && next >= stack && next <= stack + top) {
      rewards.push({ ...data });
      anchor++;
      next = numbers[anchor];
    }

    stack += top;
  }

  return rewards;
}

export function getRainbowCharater<T extends Starred>(gachaPool: readonly T[]): T[] {
  return gachaPool.filter(data => Number(data.star) === 3);
}

/**
 * The pool a draw uses: the default pool without a tag. With one, the characters carrying it,
 * plus the default pool's silver and gold unless the tag is a pool of its own.
 */
export function filterPool<T extends Pick<PoolCharacter, "star" | "tag" | "isPrincess">>(
  gachaPool: readonly T[],
  tag?: string
): T[] {
  const princessPool = gachaPool.filter(data => data.isPrincess === "1");
  if (tag === undefined) return princessPool;

  const tagged = gachaPool.filter(data => (data.tag ?? "").split(",").includes(tag));
  const last = tagged.at(-1);
  if (last === undefined) return princessPool;
  // The last tagged character decides which kind of pool the tag is.
  if (last.isPrincess === "0") return tagged;
  return tagged.concat(princessPool.filter(data => Number(data.star) < 3));
}

function boostRate<T extends Rated>(
  pool: readonly T[],
  shouldBoost: (data: T) => boolean,
  boost: number
): T[] {
  return pool.map(data => {
    if (!shouldBoost(data)) return data;
    return {
      ...data,
      rate: `${String((parseFloat(data.rate) * (100 + boost)) / 100)}%`,
    };
  });
}

export function makePickup<T extends Rated & Starred>(pool: readonly T[], rate = 100): T[] {
  return boostRate(pool, data => data.star === "3", rate);
}

/** @param rateBoost percent on top of the character's own rate */
export function applyBannerRateUp<T extends Rated & Pick<PoolCharacter, "id">>(
  pool: readonly T[],
  characterIds: readonly number[],
  rateBoost: number | null
): T[] {
  const idSet = new Set(characterIds);
  return boostRate(pool, data => idSet.has(data.id), rateBoost ?? 0);
}

/** The rate as a number of percent; 0 when there is none. */
export function parseRate(value: Rated | string | null | undefined): number {
  const raw = typeof value === "object" ? value?.rate : value;
  return parseFloat((raw ?? "0").replace("%", "")) || 0;
}

export function fmtRate(n: number): number {
  return Number(n.toFixed(4));
}

export function summarizePool(pool: readonly (Rated & Starred)[]): PoolSummary {
  const byStar = { 1: 0, 2: 0, 3: 0 };
  for (const data of pool) {
    const star = parseInt(data.star, 10);
    if (star === 1 || star === 2 || star === 3) byStar[star] += parseRate(data);
  }
  return { entries: pool.length, total: byStar[1] + byStar[2] + byStar[3], byStar };
}
