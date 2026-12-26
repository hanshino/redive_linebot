/**
 * U2：每日自動配對的純配對演算法（R8）＋可注入 RNG（KTD15）。純函式：不連 DB／Redis、
 * 不產生 match_id、不判斷下注金額或授權交集（JankenAutoMatchmakingService 的事）、不 mutate 輸入。
 */

export type Rng = () => number;

/** 呼叫端先篩好 R1/R2 資格與 R9 昨日狀態。 */
export interface PairCandidate {
  userId: string;
  wantsBet: boolean;
  wasByeYesterday: boolean;
}

export interface Pair {
  userAId: string;
  userBId: string;
  betIntentMatched: boolean;
}

/**
 * 每個輸入 userId 恰出現一次（pairs 或 byeUserIds 之一）；`userAId`/`userBId` 依輸入原順序排列。
 *
 * 優先層（R8）：`wasByeYesterday` 決定「誰先被服務」，不是把該層關在自己的小池子裡配對——
 * 同層內用 `rng` 洗牌決定服務順序，被服務者的對象一律優先同層、其次全體剩餘池，
 * 這樣 bye 只會落在可行範圍內優先權最低的一層，不會出現「昨日輪空者因意願不同而 bye」。
 * 選對象時：先同下注意願（R8 第二項），找不到才跨意願；同分類多名候選人用 `rng` 等機率選一位。
 *
 * @param options.rng 預設 `Math.random`；固定序列可重現（KTD15）
 */
export function pairForDailyRun(
  candidates: readonly PairCandidate[],
  { rng = Math.random }: { rng?: Rng } = {}
): { pairs: Pair[]; byeUserIds: string[] } {
  let pool = [...candidates];
  const tier1 = shuffle(
    candidates.filter(c => c.wasByeYesterday),
    rng
  );
  const tier2 = shuffle(
    candidates.filter(c => !c.wasByeYesterday),
    rng
  );

  const pairs: Pair[] = [];

  for (const self of [...tier1, ...tier2]) {
    if (!pool.includes(self)) continue; // 已在更早的迭代中被配走

    const rest = pool.filter(c => c !== self);
    const sameTier = rest.filter(c => c.wasByeYesterday === self.wasByeYesterday);
    const tierPool = sameTier.length > 0 ? sameTier : rest;
    const sameIntent = tierPool.filter(c => c.wantsBet === self.wantsBet);
    const partner = pickRandom(sameIntent.length > 0 ? sameIntent : tierPool, rng);
    if (!partner) continue; // 剩自己一人，留在池中、稍後結算為 bye

    const selfIsFirst = candidates.indexOf(self) < candidates.indexOf(partner);
    const [a, b] = selfIsFirst ? [self, partner] : [partner, self];
    pairs.push({
      userAId: a.userId,
      userBId: b.userId,
      betIntentMatched: partner.wantsBet === self.wantsBet,
    });

    pool = rest.filter(c => c !== partner);
  }

  return { pairs, byeUserIds: pool.map(c => c.userId) };
}

/** Fisher-Yates，用注入的 `rng` 洗牌，回傳新陣列（不 mutate `items`）。 */
function shuffle<T extends object>(items: readonly T[], rng: Rng): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const [left, right] = [shuffled[i], shuffled[j]];
    if (!left || !right) continue;
    shuffled[i] = right;
    shuffled[j] = left;
  }
  return shuffled;
}

/** 等機率隨機選一個；沒有或僅 1 個候選時不呼叫 `rng`（避免消耗無意義的注入序列）。 */
function pickRandom<T>(pool: readonly T[], rng: Rng): T | undefined {
  if (pool.length <= 1) return pool[0];
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
