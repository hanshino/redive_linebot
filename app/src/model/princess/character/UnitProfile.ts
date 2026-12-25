// `unit_profile` of the read-only game data (SQLite).
import path from "node:path";
import { openSqlite } from "../../../util/sqlite";

export interface UnitProfile {
  unit_id: number;
  unit_name: string;
}

const rediveTW = openSqlite(path.join(process.cwd(), "assets", "redive_tw.db"));

export async function all(): Promise<UnitProfile[]> {
  return await rediveTW<UnitProfile>("unit_profile").select("unit_id", "unit_name");
}
