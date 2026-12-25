import { execFile } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { knex, type Knex } from "knex";
import dbConfig from "../../../knexfile";
import { stub } from "../../../__tests__/helpers/partial";

const execFileAsync = promisify(execFile);
const TEST_DATABASE = `Princess_wbtest_runtime_utc_${String(process.pid)}_${Date.now().toString(36)}_${crypto
  .randomBytes(4)
  .toString("hex")}`;
const DATABASE_USER = process.env["DB_USER"] ?? "";
// knexfile.js is not type-checked; this is the shape it has.
const config: Knex.Config = stub(dbConfig);
const connection: Knex.MySql2ConnectionConfig = stub(dbConfig.connection);
// No database: the admin connection creates and drops it.
const adminConnection: Knex.MySql2ConnectionConfig = {
  ...connection,
  user: "root",
  password: process.env["DB_PASSWORD"] ?? "",
};
delete adminConnection.database;

const admin = knex({ ...config, connection: adminConnection });

jest.setTimeout(30000);

beforeAll(async () => {
  await admin.raw(
    `CREATE DATABASE \`${TEST_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
  );
  await admin.raw(`GRANT ALL PRIVILEGES ON \`${TEST_DATABASE}\`.* TO ??@'%'`, [DATABASE_USER]);
});

afterAll(async () => {
  let cleanupError: unknown;
  try {
    await admin.raw(`DROP DATABASE IF EXISTS \`${TEST_DATABASE}\``);
  } catch (error) {
    cleanupError = error;
  }
  try {
    await admin.destroy();
  } catch (error) {
    cleanupError ??= error;
  }
  if (cleanupError !== undefined) {
    throw cleanupError instanceof Error
      ? cleanupError
      : new Error("runtime UTC test database cleanup failed", { cause: cleanupError });
  }
});

test("runtime database uses Taipei session time and preserves exact JavaScript instants", async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    ["--import", "tsx", path.join(__dirname, "runtimeMysqlUtcProbe.ts")],
    {
      cwd: path.resolve(__dirname, "../../.."),
      env: {
        ...process.env,
        QUERY_LOG: "0",
        RUNTIME_UTC_TEST_DATABASE: TEST_DATABASE,
        TZ: "Asia/Taipei",
      },
    }
  );
  const result = JSON.parse(stdout);

  expect(result.sessionTimezone).toBe("+08:00");
  expect(result.insertedAt).toBe("2026-07-19T12:34:56.789Z");
  expect(result.insertedAtText).toBe("2026-07-19 20:34:56.789");
  expect(new Date(result.createdAt).getTime()).toBeGreaterThanOrEqual(
    new Date(result.beforeSession).getTime()
  );
  expect(new Date(result.createdAt).getTime()).toBeLessThanOrEqual(
    new Date(result.afterSession).getTime()
  );
});
