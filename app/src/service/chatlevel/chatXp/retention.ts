import * as ChatExpEvent from "../../../model/chatlevel/ChatExpEvent";

// Spec line 545 — chat_exp_events is a 30-day rolling event log. The retention
// cap keeps the table sized for hot-path queries (per-user audits, anomaly
// scans) while older rows that only matter for analytics get dropped.
const RETENTION_DAYS = 30;

export async function pruneEvents(): Promise<{ deleted: number; days: number }> {
  const deleted = await ChatExpEvent.deleteOlderThan(RETENTION_DAYS);
  return { deleted, days: RETENTION_DAYS };
}
