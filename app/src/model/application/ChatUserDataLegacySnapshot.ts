// The pre-prestige `chat_user_data`, kept under another name during the rollback window.
// Only bin/rollback-prestige-system touches it.
import { sql } from "kysely";
import { queryBuilder } from "../queryBuilder";
import { TABLE as CURRENT_TABLE } from "./ChatUserData";

export const TABLE = "chat_user_data_legacy_snapshot";

async function tableExists(table: string): Promise<boolean> {
  const { rows } =
    await sql`select * from information_schema.tables where table_name = ${table} and table_schema = database()`.execute(
      queryBuilder()
    );
  return rows.length > 0;
}

export async function exists(): Promise<boolean> {
  return await tableExists(TABLE);
}

export async function currentTableExists(): Promise<boolean> {
  return await tableExists(CURRENT_TABLE);
}

/**
 * Drops the current `chat_user_data` and puts the snapshot back under that name.
 *
 * DROP first, then RENAME. Order matters because both targets share the name. If the RENAME fails
 * after the DROP, the operator must restore from a logical backup — the runbook documents this.
 */
export async function replaceCurrentTable(): Promise<void> {
  await queryBuilder().schema.dropTable(CURRENT_TABLE).execute();
  await sql`rename table ${sql.table(TABLE)} to ${sql.table(CURRENT_TABLE)}`.execute(
    queryBuilder()
  );
}
