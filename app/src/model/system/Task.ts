// `tasks` of the local task log (SQLite): when each cron job last ran.
import path from "node:path";
import { openSqlite } from "../../util/sqlite";

interface TaskRow {
  id: number;
  name: string;
  description: string;
  last_run_at: Date;
}

const taskDb = openSqlite(path.join(process.cwd(), "assets", "task.db"));

/** Creates the table on the first start. */
export async function init(): Promise<void> {
  if (await taskDb.schema.hasTable("tasks")) return;

  await taskDb.schema.createTable("tasks", table => {
    table.increments("id").primary();
    table.string("name");
    table.string("description").comment("任務描述");
    table.timestamp("last_run_at").comment("上次執行時間");
  });
}

export async function write(
  { name, description }: { name: string; description: string },
  lastRunAt: Date
): Promise<void> {
  const row = await taskDb<TaskRow>("tasks").where({ name }).first();
  if (row) {
    await taskDb<TaskRow>("tasks").where({ name }).update({ last_run_at: lastRunAt });
  } else {
    await taskDb<TaskRow>("tasks").insert({ name, description, last_run_at: lastRunAt });
  }
}
