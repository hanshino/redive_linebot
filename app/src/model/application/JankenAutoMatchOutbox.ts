import type { Insertable } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { JankenAutoMatchOutbox as JankenAutoMatchOutboxTable } from "../schema.generated";

export const EVENT_NAMES = Object.freeze(["janken_win", "janken_challenge"] as const);
export type OutboxEventName = (typeof EVENT_NAMES)[number];

export type NewOutboxEvent = Pick<
  Insertable<JankenAutoMatchOutboxTable>,
  "match_id" | "role" | "user_id" | "occurred_at"
> & {
  event_name: OutboxEventName;
  /** 該場所屬 Asia/Taipei 曆日，"YYYY-MM-DD" */
  run_date: string;
  /** 物件會 JSON.stringify；字串視為已序列化 */
  payload?: Readonly<Record<string, unknown>> | string | null;
};

class UnsupportedOutboxEventError extends Error {
  public readonly code = "INVALID_JANKEN_AUTO_MATCH_OUTBOX_EVENT";

  public constructor() {
    super("Unsupported janken auto-match outbox event");
  }
}

function isEventName(name: string): boolean {
  return EVENT_NAMES.some(known => known === name);
}

/**
 * 自動配對成就事件 outbox（KTD4）。unique (match_id, role, event_name)。
 * 與結算同一交易內批次寫入事件；consumer 是 JankenAutoMatchOutboxService。
 */
export async function insertEvents(
  events: readonly NewOutboxEvent[],
  trx?: Executor | null
): Promise<void> {
  const rows = events.map(event => {
    if (!isEventName(event.event_name)) throw new UnsupportedOutboxEventError();
    const { match_id, role, event_name, run_date, user_id, payload, occurred_at } = event;
    return {
      match_id,
      role,
      event_name,
      run_date: dateValue(run_date),
      user_id,
      occurred_at,
      ...(payload === undefined
        ? {}
        : {
            payload:
              payload === null || typeof payload === "string" ? payload : JSON.stringify(payload),
          }),
    };
  });
  if (rows.length === 0) return;
  await queryBuilder(trx).insertInto("janken_auto_match_outbox").values(rows).execute();
}
