import { sql } from "kysely";
import { dateValue, queryBuilder, type Executor, type Id } from "../queryBuilder";

/** 傷害榜 / 解題榜 */
export type Board = "damage" | "puzzle";

export interface BoardRow {
  user_id: string;
  /** Damage, or puzzle points where 100 a day is the best possible answer. */
  score: number;
}

/**
 * Creates the player's row for the day if it is not there. Outside the strike's transaction: rolled
 * back with a rejected first strike, it would deadlock the other strikes waiting to insert it.
 */
export async function ensure(userId: string, date: string): Promise<void> {
  await queryBuilder()
    .insertInto("raid_daily_result")
    .values({ user_id: userId, date: dateValue(date) })
    .onDuplicateKeyUpdate({ user_id: userId })
    .execute();
}

/**
 * Locks the player's row for the day, which `ensure` made: this is what serialises their strikes.
 * @returns how many strikes the player has made that day
 */
export async function lock(trx: Executor, userId: string, date: string): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_daily_result")
    .select("strikes")
    .where("user_id", "=", userId)
    .where("date", "=", dateValue(date))
    .forUpdate()
    .executeTakeFirstOrThrow();
  return row.strikes;
}

export async function addStrike(
  trx: Executor,
  strike: { userId: string; date: string; damage: number; puzzleDamage: number; at: Date }
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("raid_daily_result")
    .set(eb => ({
      strikes: eb("strikes", "+", 1),
      damage: eb("damage", "+", strike.damage),
      puzzle_damage: eb("puzzle_damage", "+", strike.puzzleDamage),
      last_strike_at: strike.at,
    }))
    .where("user_id", "=", strike.userId)
    .where("date", "=", dateValue(strike.date))
    .execute();
}

function scoreOf(board: Board) {
  return board === "damage"
    ? sql<string>`r.damage`
    : sql<string>`r.puzzle_damage * 100 / d.best_damage`;
}

/** The best of one day. Of equal scores, the one who finished first comes first. */
export async function dailyRanking(
  board: Board,
  date: string,
  limit: number,
  trx?: Executor | null
): Promise<BoardRow[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("raid_daily_result as r")
    .innerJoin("raid_day as d", "d.date", "r.date")
    .select(["r.user_id", scoreOf(board).as("score")])
    .where("r.date", "=", dateValue(date))
    .where("r.strikes", ">", 0)
    .orderBy("score", "desc")
    .orderBy("r.last_strike_at", "asc")
    .orderBy("r.user_id", "asc")
    .limit(limit)
    .execute();
  return rows.map(row => ({ user_id: row.user_id, score: Number(row.score) }));
}

/** The best of an event, each player by the sum of their best `days` days. */
export async function eventRanking(
  board: Board,
  eventId: Id,
  { days, limit }: { days: number; limit: number },
  trx?: Executor | null
): Promise<BoardRow[]> {
  const score = scoreOf(board);
  const rows = await queryBuilder(trx)
    .selectFrom(eb =>
      eb
        .selectFrom("raid_daily_result as r")
        .innerJoin("raid_day as d", "d.date", "r.date")
        .select([
          "r.user_id",
          "r.last_strike_at",
          score.as("score"),
          sql<number>`ROW_NUMBER() OVER (PARTITION BY r.user_id ORDER BY ${score} DESC, r.last_strike_at)`.as(
            "nth"
          ),
        ])
        .where("d.event_id", "=", eventId)
        .where("r.strikes", ">", 0)
        .as("daily")
    )
    .select(eb => [
      "user_id",
      eb.fn.sum<string>("score").as("total"),
      eb.fn.max("last_strike_at").as("reached_at"),
    ])
    .where("nth", "<=", days)
    .groupBy("user_id")
    .orderBy("total", "desc")
    .orderBy("reached_at", "asc")
    .orderBy("user_id", "asc")
    .limit(limit)
    .execute();
  return rows.map(row => ({ user_id: row.user_id, score: Number(row.total) }));
}

/** Everyone who struck on a day this boss stood. */
export async function listParticipants(bossId: Id, trx?: Executor | null): Promise<string[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("raid_daily_result as r")
    .innerJoin("raid_day as d", "d.date", "r.date")
    .select("r.user_id")
    .distinct()
    .where("d.boss_id", "=", bossId)
    .where("r.strikes", ">", 0)
    .execute();
  return rows.map(row => row.user_id);
}

/** Everyone who made at least `strikes` strikes on every day of the event. */
export async function listFullAttendance(
  eventId: Id,
  strikes: number,
  trx?: Executor | null
): Promise<string[]> {
  const days = queryBuilder(trx)
    .selectFrom("raid_day")
    .select(eb => eb.fn.countAll().as("days"))
    .where("event_id", "=", eventId);
  const rows = await queryBuilder(trx)
    .selectFrom("raid_daily_result as r")
    .innerJoin("raid_day as d", "d.date", "r.date")
    .select("r.user_id")
    .where("d.event_id", "=", eventId)
    .where("r.strikes", ">=", strikes)
    .groupBy("r.user_id")
    .having(eb => eb.fn.countAll(), "=", days)
    .execute();
  return rows.map(row => row.user_id);
}

/** Whether the player struck on a day this boss stood. */
export async function hasStruck(
  userId: string,
  bossId: Id,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("raid_daily_result as r")
    .innerJoin("raid_day as d", "d.date", "r.date")
    .select("r.user_id")
    .where("r.user_id", "=", userId)
    .where("d.boss_id", "=", bossId)
    .where("r.strikes", ">", 0)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
