// Run as its own process by runtimeMysqlUtc.test: the real pool, on a throwaway database.
import { createDatabase, mysql } from "../../src/util/mysql";

interface ProbeRow {
  inserted_at: Date;
  created_at: Date;
}

async function run(): Promise<void> {
  const testDatabase = process.env["RUNTIME_UTC_TEST_DATABASE"];
  if (testDatabase === undefined || testDatabase === "") {
    throw new Error("RUNTIME_UTC_TEST_DATABASE is required");
  }
  if (process.env["TZ"] !== "Asia/Taipei") {
    throw new Error("runtime UTC probe requires TZ=Asia/Taipei");
  }

  const runtimeDatabase = createDatabase(testDatabase);
  try {
    await runtimeDatabase.schema.createTable("runtime_utc_probe", table => {
      table.increments("id").primary();
      table.dateTime("inserted_at", { precision: 3 }).notNullable();
      table
        .dateTime("created_at", { precision: 3 })
        .notNullable()
        .defaultTo(runtimeDatabase.raw("CURRENT_TIMESTAMP(3)"));
    });

    const [timezoneRows] = await runtimeDatabase.raw("SELECT @@session.time_zone AS session_tz");
    const instant = new Date("2026-07-19T12:34:56.789Z");
    const [beforeRows] = await runtimeDatabase.raw("SELECT CURRENT_TIMESTAMP(3) AS session_now");
    const [id] = await runtimeDatabase("runtime_utc_probe").insert({ inserted_at: instant });
    const row: ProbeRow | undefined = await runtimeDatabase("runtime_utc_probe")
      .where({ id: id ?? 0 })
      .first();
    if (!row) throw new Error("the probe row was not written");
    const [insertedAtTextRows] = await runtimeDatabase.raw(
      "SELECT DATE_FORMAT(inserted_at, '%Y-%m-%d %H:%i:%s.%f') AS inserted_at_text FROM runtime_utc_probe WHERE id = ?",
      [id ?? 0]
    );
    const [afterRows] = await runtimeDatabase.raw("SELECT CURRENT_TIMESTAMP(3) AS session_now");

    process.stdout.write(
      JSON.stringify({
        sessionTimezone: timezoneRows[0].session_tz,
        insertedAt: row.inserted_at.toISOString(),
        insertedAtText: insertedAtTextRows[0].inserted_at_text.slice(0, 23),
        createdAt: row.created_at.toISOString(),
        beforeSession: beforeRows[0].session_now.toISOString(),
        afterSession: afterRows[0].session_now.toISOString(),
      })
    );
  } finally {
    await runtimeDatabase.destroy();
    await mysql.destroy();
  }
}

run().catch((error: unknown) => {
  const report = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${report}\n`);
  process.exitCode = 1;
});
