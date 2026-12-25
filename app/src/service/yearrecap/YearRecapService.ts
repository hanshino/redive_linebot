import * as YearRecap from "../../model/yearrecap/YearRecap";
import * as YearRecapSource from "../../model/yearrecap/YearRecapSource";
import { fieldsOf } from "../../util/requestBody";
import { assemble, type Recap } from "./yearRecapAssembly";

const SAVE_BATCH_SIZE = 200;

/** The player's most recent recap, flattened with its year; null when they have none. */
export async function getLatest(userId: string): Promise<Readonly<Record<string, unknown>> | null> {
  const row = await YearRecap.findLatestByUser(userId);
  if (!row) return null;
  const payload: unknown = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
  return { year: row.year, ...fieldsOf(payload) };
}

/** Works out every user's recap of `year` (user id → recap) without storing it. */
export async function build(year: number): Promise<Map<string, Recap>> {
  return assemble(await YearRecapSource.fetchYear(year));
}

/** Stores the recaps of `year`, replacing the ones already there. */
export async function save(year: number, recaps: ReadonlyMap<string, Recap>): Promise<void> {
  const rows = [...recaps].map(([userId, recap]) => ({
    user_id: userId,
    year,
    payload: JSON.stringify(recap),
  }));
  for (let i = 0; i < rows.length; i += SAVE_BATCH_SIZE) {
    await YearRecap.upsertMany(rows.slice(i, i + SAVE_BATCH_SIZE));
  }
}
