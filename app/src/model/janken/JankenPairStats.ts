import { sql, type Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenPairStats as JankenPairStatsTable } from "../schema.generated";

export type JankenPairStatsRow = Selectable<JankenPairStatsTable>;

/** What one match adds to its pair. */
export interface PairOutcome {
  aWins?: number;
  bWins?: number;
  draws?: number;
}

/** Locks the pair's row (鎖序 ④) and reads it. A pair is stored once, as (smaller id, larger id). */
export async function lockPair(
  playerA: string,
  playerB: string,
  trx: Executor
): Promise<JankenPairStatsRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_pair_stats")
    .selectAll()
    .where("player_a", "=", playerA)
    .where("player_b", "=", playerB)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

/** Counts one more match for the pair, opening its row on the first. */
export async function recordMatch(
  playerA: string,
  playerB: string,
  { aWins = 0, bWins = 0, draws = 0 }: PairOutcome,
  trx: Executor
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("janken_pair_stats")
    .values({
      player_a: playerA,
      player_b: playerB,
      matches: 1,
      a_wins: aWins,
      b_wins: bWins,
      draws,
      last_match_at: sql<Date>`NOW()`,
    })
    .onDuplicateKeyUpdate({
      matches: sql<number>`matches + 1`,
      a_wins: sql<number>`a_wins + VALUES(a_wins)`,
      b_wins: sql<number>`b_wins + VALUES(b_wins)`,
      draws: sql<number>`draws + VALUES(draws)`,
      last_match_at: sql<Date>`VALUES(last_match_at)`,
    })
    .execute();
}
