import * as UserModel from "../../model/user/User";
import type { Board, BoardRow } from "../../model/worldboss/RaidDailyResult";
import { getDailyRanking, getEventRanking, getLatest } from "./RaidEventService";

export type { Board } from "../../model/worldboss/RaidDailyResult";

export interface NamedRow {
  userId: string;
  name: string | null;
  score: number;
}

async function named(rows: readonly BoardRow[]): Promise<NamedRow[]> {
  const names = await UserModel.getDisplayNames(rows.map(row => row.user_id));
  return rows.map(row => ({
    userId: row.user_id,
    name: names.get(row.user_id) ?? null,
    score: row.score,
  }));
}

/** @param date YYYY-MM-DD */
export async function rankDay(board: Board, date: string, limit: number): Promise<NamedRow[]> {
  return await named(await getDailyRanking(board, date, limit));
}

/** 進行中或剛結束的那一期 */
export async function rankLatestEvent(board: Board, limit: number): Promise<NamedRow[]> {
  const latest = await getLatest();
  return latest ? await named(await getEventRanking(board, latest.id, limit)) : [];
}
