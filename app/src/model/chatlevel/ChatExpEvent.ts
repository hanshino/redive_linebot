import { sql, type Insertable, type RawBuilder, type Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { ChatExpEvents } from "../schema.generated";

export type ChatExpEventRow = Selectable<ChatExpEvents>;

/** `modifiers` and `weather_effects` are stored as JSON. */
export type NewChatExpEvent = Omit<
  Insertable<ChatExpEvents>,
  "id" | "modifiers" | "weather_effects" | "weather_protected"
> & {
  modifiers: object | null;
  weather_effects: object | null;
  weather_protected: boolean;
};

export interface EventRange {
  userId: string;
  /** YYYY-MM-DD */
  from: string;
  /** YYYY-MM-DD, inclusive */
  to: string;
  limit?: number;
  /** With `beforeTs`: only what comes after this event in the listing. */
  beforeId?: Id | null | undefined;
  beforeTs?: string | null | undefined;
}

const jsonText = (value: object | null): string | null =>
  value === null ? null : JSON.stringify(value);

export async function insertEvent(event: NewChatExpEvent, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("chat_exp_events")
    .values({
      ...event,
      modifiers: jsonText(event.modifiers),
      weather_effects: jsonText(event.weather_effects),
      weather_protected: event.weather_protected ? 1 : 0,
    })
    .execute();
}

/** A point in time bound as its text, which MySQL reads in the session's zone. */
function timeValue(text: string): RawBuilder<Date> {
  return sql<Date>`${text}`;
}

/** The player's events in the range, newest first. */
export async function findInRange(
  { userId, from, to, limit = 1000, beforeId, beforeTs }: EventRange,
  trx?: Executor | null
): Promise<ChatExpEventRow[]> {
  let query = queryBuilder(trx)
    .selectFrom("chat_exp_events")
    .selectAll()
    .where("user_id", "=", userId)
    .where("ts", ">=", timeValue(`${from} 00:00:00`))
    .where("ts", "<", timeValue(`${to} 23:59:59.999`))
    .orderBy("ts", "desc")
    .orderBy("id", "desc")
    .limit(Math.trunc(limit));

  const cursorTs = beforeTs ?? "";
  const cursorId = beforeId ?? 0;
  if (cursorTs !== "" && Boolean(cursorId)) {
    query = query.where(eb =>
      eb.or([
        eb("ts", "<", timeValue(cursorTs)),
        eb.and([eb("ts", "=", timeValue(cursorTs)), eb("id", "<", cursorId)]),
      ])
    );
  }
  return await query.execute();
}

export async function findLatestByUser(
  userId: string,
  trx?: Executor | null
): Promise<ChatExpEventRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_events")
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("ts", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
}

/** @returns how many rows were deleted */
export async function deleteOlderThan(days: number, trx?: Executor | null): Promise<number> {
  const { numDeletedRows } = await queryBuilder(trx)
    .deleteFrom("chat_exp_events")
    .where("ts", "<", sql<Date>`NOW() - INTERVAL ${days} DAY`)
    .executeTakeFirstOrThrow();
  return Number(numDeletedRows);
}
