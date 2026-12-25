import * as TopicDaily from "../../model/application/TopicDaily";
import { daysAgoUtc8 } from "../../util/date";

// 90 days: covers the 30-day word-cloud window plus a ~60-day buffer for the
// future 飆升 (trending) baseline which needs 14–30 days of history beyond the
// display window.
export const RETENTION_DAYS = 90;

export interface PruneResult {
  deleted: number;
  /** YYYY-MM-DD: the first day kept. */
  cutoff: string;
}

/** Deletes the word-cloud counts past their retention. */
export async function pruneExpired(): Promise<PruneResult> {
  const cutoff = daysAgoUtc8(RETENTION_DAYS);
  const deleted = await TopicDaily.deleteBefore(cutoff);
  return { deleted, cutoff };
}
