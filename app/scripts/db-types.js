// Generates src/model/schema.generated.ts: the type of every table, read from a database that
// was just built by the migrations. The local Princess database is not used, because it can
// carry tables from other branches.
//
//   yarn db:types            regenerate (run after adding a migration)
//   yarn db:types --verify   fail if the committed file is out of date (CI)
const path = require("path");
const { spawnSync } = require("child_process");
const knex = require("knex");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), quiet: true });
const config = require("../knexfile");

const OUT_FILE = "src/model/schema.generated.ts";
const DATABASE = `Princess_types_${process.pid}`;

// mysql2 runs with supportBigNumbers: a BIGINT comes back as a number while it fits in a double
// and as a string once it does not. Reads have to handle both; writes may also pass a bigint.
const BIGINT = "ColumnType<number | string, bigint | number | string, bigint | number | string>";
// A DECIMAL is read as a string and may be written as a number.
const DECIMAL = "ColumnType<string, number | string, number | string>";

const root = { ...config.connection, user: "root", password: process.env.DB_PASSWORD };

async function main() {
  const admin = knex({ ...config, connection: { ...root, database: undefined } });
  let status;
  try {
    // No collation: the migrations assume the server default (see the baseline migration).
    await admin.raw("CREATE DATABASE ??", [DATABASE]);
    const fresh = knex({ ...config, connection: { ...root, database: DATABASE } });
    try {
      await fresh.migrate.latest({ directory: path.resolve(__dirname, "../migrations") });
    } finally {
      await fresh.destroy();
    }

    const url = new URL("mysql://localhost");
    url.hostname = root.host;
    url.port = String(root.port || 3306);
    url.username = root.user;
    url.password = root.password;
    url.pathname = `/${DATABASE}`;

    const result = spawnSync(
      path.resolve(__dirname, "../node_modules/.bin/kysely-codegen"),
      [
        "--dialect=mysql",
        `--out-file=${OUT_FILE}`,
        "--exclude-pattern=knex_migrations*",
        `--type-mapping=${JSON.stringify({ bigint: BIGINT, decimal: DECIMAL })}`,
        "--url=env(DATABASE_URL)",
        ...process.argv.slice(2),
      ],
      {
        cwd: path.resolve(__dirname, ".."),
        env: { ...process.env, DATABASE_URL: url.href },
        stdio: "inherit",
      }
    );
    status = result.status ?? 1;
  } finally {
    await admin.raw("DROP DATABASE IF EXISTS ??", [DATABASE]);
    await admin.destroy();
  }
  process.exit(status);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
