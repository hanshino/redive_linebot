// What the year recap is built from: whole-table reads of one year, run by hand once a year by
// bin/YearRecapBuild. Dates are compared on the app connection, which is pinned to +08:00 (see
// util/mysql.ts).
import { sql, type RawBuilder, type Selectable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { Achievements, GachaPool, JankenResult } from "../schema.generated";

/** A COUNT, or a SUM, which mysql2 returns as a decimal string. */
type Total = number | string;

/** From `start` (inclusive) to `end` (exclusive). */
interface Period {
  start: RawBuilder<Date>;
  end: RawBuilder<Date>;
}

interface UserCount {
  user_id: string;
  c: Total;
}

export interface RecapSource {
  /** Active days, by user and then ascending. `d` is YYYY-MM-DD. */
  chatDays: { user_id: string; d: string; msg_count: number }[];
  /** Nights with a message between 02:00 and 04:59. */
  lateNights: UserCount[];
  /** Each user's five most used keywords, most used first. */
  keywords: (UserCount & { keyword: string })[];
  gacha: { user_id: string; pulls: Total | null; rainbow: Total | null }[];
  /** The rainbow character each user drew most. */
  favorites: (UserCount & { character_id: number })[];
  pool: Pick<Selectable<GachaPool>, "ID" | "Name" | "HeadImage_Url">[];
  /** Every match result, oldest first. */
  jankenResults: Pick<Selectable<JankenResult>, "user_id" | "result">[];
  jankenChoices: (UserCount & { choice: string })[];
  jankenOpponents: (UserCount & { display_name: string | null })[];
  signin: { user_id: string; days: Total; makeup: Total | null }[];
  achievementUnlocks: { user_id: string; achievement_id: number }[];
  /** Over all time, not only this year. */
  achievementOwners: { achievement_id: number; c: Total }[];
  achievements: Pick<Selectable<Achievements>, "id" | "name" | "icon">[];
  prestige: UserCount[];
  race: {
    user_id: string;
    bets: Total;
    hits: Total | null;
    maxPayout: number | null;
    net: Total | null;
  }[];
}

async function rowsOf<T>(query: RawBuilder<T>, trx?: Executor | null): Promise<T[]> {
  return (await query.execute(queryBuilder(trx))).rows;
}

async function chatDays(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["chatDays"]> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_daily")
    .select(["user_id", sql<string>`DATE_FORMAT(date, '%Y-%m-%d')`.as("d"), "msg_count"])
    .where("date", ">=", start)
    .where("date", "<", end)
    .where("msg_count", ">", 0)
    .orderBy("user_id")
    .orderBy("date")
    .execute();
}

/**
 * chat_exp_events goes back to late November 2026: older rows were pruned until then, so the 2026 recap
 * covers only its last weeks. ts is a Taipei-local DATETIME.
 */
async function lateNights({ start, end }: Period, trx?: Executor | null): Promise<UserCount[]> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_events")
    .select(["user_id", sql<Total>`COUNT(DISTINCT DATE(ts))`.as("c")])
    .where("ts", ">=", start)
    .where("ts", "<", end)
    .where(sql<boolean>`HOUR(ts) BETWEEN 2 AND 4`)
    .groupBy("user_id")
    .execute();
}

async function keywords(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["keywords"]> {
  return await rowsOf(
    sql<RecapSource["keywords"][number]>`SELECT user_id, keyword, c FROM (
         SELECT user_id, keyword, SUM(message_count) AS c,
                ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY SUM(message_count) DESC, keyword) AS rn
           FROM topic_daily WHERE stat_date >= ${start} AND stat_date < ${end}
          GROUP BY user_id, keyword
       ) t WHERE rn <= 5 ORDER BY user_id, rn`,
    trx
  );
}

async function gacha({ start, end }: Period, trx?: Executor | null): Promise<RecapSource["gacha"]> {
  return await queryBuilder(trx)
    .selectFrom("gacha_record")
    .select(eb => [
      "user_id",
      sql<Total | null>`SUM(silver + gold + rainbow)`.as("pulls"),
      eb.fn.sum<Total | null>("rainbow").as("rainbow"),
    ])
    .where("created_at", ">=", start)
    .where("created_at", "<", end)
    .groupBy("user_id")
    .execute();
}

async function favorites(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["favorites"]> {
  return await rowsOf(
    sql<RecapSource["favorites"][number]>`SELECT user_id, character_id, c FROM (
         SELECT user_id, character_id, COUNT(*) AS c,
                ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY COUNT(*) DESC, character_id) AS rn
           FROM gacha_record_detail
          WHERE star = 3 AND created_at >= ${start} AND created_at < ${end}
          GROUP BY user_id, character_id
       ) t WHERE rn = 1`,
    trx
  );
}

async function pool(trx?: Executor | null): Promise<RecapSource["pool"]> {
  return await queryBuilder(trx)
    .selectFrom("gacha_pool")
    .select(["ID", "Name", "HeadImage_Url"])
    .execute();
}

async function jankenResults(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["jankenResults"]> {
  return await queryBuilder(trx)
    .selectFrom("janken_result as r")
    .innerJoin("janken_records as m", "m.id", "r.record_id")
    .select(["r.user_id", "r.result"])
    .where("m.created_at", ">=", start)
    .where("m.created_at", "<", end)
    .orderBy("m.created_at")
    .orderBy("m.id")
    .execute();
}

/** Both players of every match, as (user_id, choice, opp). */
function jankenSides({ start, end }: Period): RawBuilder<unknown> {
  return sql`(
    SELECT user_id, p1_choice AS choice, target_user_id AS opp FROM janken_records
      WHERE created_at >= ${start} AND created_at < ${end}
    UNION ALL
    SELECT target_user_id, p2_choice, user_id FROM janken_records
      WHERE created_at >= ${start} AND created_at < ${end}
  ) s`;
}

async function jankenChoices(
  period: Period,
  trx?: Executor | null
): Promise<RecapSource["jankenChoices"]> {
  return await rowsOf(
    sql<RecapSource["jankenChoices"][number]>`SELECT user_id, choice, COUNT(*) AS c
         FROM ${jankenSides(period)}
        WHERE choice IS NOT NULL GROUP BY user_id, choice`,
    trx
  );
}

async function jankenOpponents(
  period: Period,
  trx?: Executor | null
): Promise<RecapSource["jankenOpponents"]> {
  return await rowsOf(
    sql<RecapSource["jankenOpponents"][number]>`SELECT g.user_id, g.c, u.display_name FROM (
         SELECT user_id, opp, COUNT(*) AS c FROM ${jankenSides(period)} GROUP BY user_id, opp
       ) g LEFT JOIN user u ON u.platform_id = g.opp`,
    trx
  );
}

async function signin(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["signin"]> {
  return await queryBuilder(trx)
    .selectFrom("signin_ledger")
    .select(eb => [
      "user_id",
      eb.fn.countAll<Total>().as("days"),
      sql<Total | null>`SUM(source = 'makeup')`.as("makeup"),
    ])
    .where("signin_date", ">=", start)
    .where("signin_date", "<", end)
    .groupBy("user_id")
    .execute();
}

async function achievementUnlocks(
  { start, end }: Period,
  trx?: Executor | null
): Promise<RecapSource["achievementUnlocks"]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select(["user_id", "achievement_id"])
    .where("unlocked_at", ">=", start)
    .where("unlocked_at", "<", end)
    .execute();
}

async function achievementOwners(trx?: Executor | null): Promise<RecapSource["achievementOwners"]> {
  return await queryBuilder(trx)
    .selectFrom("user_achievements")
    .select(eb => ["achievement_id", eb.fn.countAll<Total>().as("c")])
    .groupBy("achievement_id")
    .execute();
}

async function achievements(trx?: Executor | null): Promise<RecapSource["achievements"]> {
  return await queryBuilder(trx)
    .selectFrom("achievements")
    .select(["id", "name", "icon"])
    .execute();
}

async function prestige({ start, end }: Period, trx?: Executor | null): Promise<UserCount[]> {
  return await queryBuilder(trx)
    .selectFrom("user_prestige_history")
    .select(eb => ["user_id", eb.fn.countAll<Total>().as("c")])
    .where("prestiged_at", ">=", start)
    .where("prestiged_at", "<", end)
    .groupBy("user_id")
    .execute();
}

async function race({ start, end }: Period, trx?: Executor | null): Promise<RecapSource["race"]> {
  return await queryBuilder(trx)
    .selectFrom("race_bet")
    .select(eb => [
      "user_id",
      eb.fn.countAll<Total>().as("bets"),
      sql<Total | null>`SUM(payout > 0)`.as("hits"),
      eb.fn.max<number | null>("payout").as("maxPayout"),
      sql<Total | null>`SUM(payout) - SUM(amount)`.as("net"),
    ])
    .where("created_at", ">=", start)
    .where("created_at", "<", end)
    .groupBy("user_id")
    .execute();
}

/** Everything the recaps of `year` (Taipei calendar) are assembled from. */
export async function fetchYear(year: number, trx?: Executor | null): Promise<RecapSource> {
  const period: Period = {
    start: dateValue(`${String(year)}-01-01`),
    end: dateValue(`${String(year + 1)}-01-01`),
  };
  const [
    chatDayRows,
    lateNightRows,
    keywordRows,
    gachaRows,
    favoriteRows,
    poolRows,
    resultRows,
    choiceRows,
    opponentRows,
    signinRows,
    unlockRows,
    ownerRows,
    achievementRows,
    prestigeRows,
    raceRows,
  ] = await Promise.all([
    chatDays(period, trx),
    lateNights(period, trx),
    keywords(period, trx),
    gacha(period, trx),
    favorites(period, trx),
    pool(trx),
    jankenResults(period, trx),
    jankenChoices(period, trx),
    jankenOpponents(period, trx),
    signin(period, trx),
    achievementUnlocks(period, trx),
    achievementOwners(trx),
    achievements(trx),
    prestige(period, trx),
    race(period, trx),
  ]);
  return {
    chatDays: chatDayRows,
    lateNights: lateNightRows,
    keywords: keywordRows,
    gacha: gachaRows,
    favorites: favoriteRows,
    pool: poolRows,
    jankenResults: resultRows,
    jankenChoices: choiceRows,
    jankenOpponents: opponentRows,
    signin: signinRows,
    achievementUnlocks: unlockRows,
    achievementOwners: ownerRows,
    achievements: achievementRows,
    prestige: prestigeRows,
    race: raceRows,
  };
}
