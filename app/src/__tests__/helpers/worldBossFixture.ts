import crypto from "node:crypto";
import path from "node:path";
import { knex, type Knex } from "knex";
import dbConfig from "../../../knexfile";
import * as minigameLevelSeeder from "../../../seeds/MinigameLevelSeeder";

export const PREFIX = "__wbtest_";
export const ACTIVE_SLOT = 1;
export const DATABASE_PREFIX = "Princess_wbtest_";
// Setup runs every migration: about 5 s on an idle machine, but over 30 s when other work competes
// for the CPU and disk. Matches the 90 s several of these suites give their tests.
export const SETUP_TIMEOUT_MS = 90000;

export interface WorldBossTestDatabase {
  mysql: Knex;
  databaseName: string;
  namePrefix: string;
  /** @returns the name of the database the connection is on */
  setup: () => Promise<string>;
  teardown: () => Promise<void>;
}

export function slotFor(): number {
  return ACTIVE_SLOT;
}

function databaseLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
}

export function createWorldBossTestDatabase(label: string): WorldBossTestDatabase {
  const namePrefix = `${DATABASE_PREFIX}${databaseLabel(label)}_`;
  const databaseName = `${namePrefix}${String(process.pid)}_${Date.now().toString(36)}_${crypto
    .randomBytes(4)
    .toString("hex")}`;
  // knexfile.js is not type-checked; this is the shape it has.
  const config = dbConfig as unknown as Knex.Config;
  const connection = dbConfig.connection as unknown as Knex.MySql2ConnectionConfig;
  // No database: the admin connection creates and drops it.
  const serverConnection: Knex.MySql2ConnectionConfig = {
    ...connection,
    user: "root",
    password: process.env["DB_PASSWORD"] ?? "",
  };
  delete serverConnection.database;

  const admin = knex({ ...config, connection: serverConnection });
  const mysql = knex({ ...config, connection: { ...connection, database: databaseName } });
  let appDestroyed = false;
  let adminDestroyed = false;

  async function destroyApp(): Promise<void> {
    if (!appDestroyed) {
      appDestroyed = true;
      await mysql.destroy();
    }
  }

  async function destroyAdmin(): Promise<void> {
    if (!adminDestroyed) {
      adminDestroyed = true;
      await admin.destroy();
    }
  }

  async function teardown(): Promise<void> {
    let cleanupError: unknown;
    try {
      await destroyApp();
    } catch (error) {
      cleanupError = error;
    }
    try {
      if (!adminDestroyed) await admin.raw(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    } catch (error) {
      cleanupError ??= error;
    }
    try {
      await destroyAdmin();
    } catch (error) {
      cleanupError ??= error;
    }
    if (cleanupError !== undefined) {
      throw cleanupError instanceof Error
        ? cleanupError
        : new Error("World Boss test database cleanup failed", { cause: cleanupError });
    }
  }

  async function setup(): Promise<string> {
    try {
      await admin.raw(
        `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
      );
      await admin.raw(`GRANT ALL PRIVILEGES ON \`${databaseName}\`.* TO ??@'%'`, [
        process.env["DB_USER"] ?? "",
      ]);

      const [rows] = await mysql.raw<[{ database_name: string }[]]>(
        "SELECT DATABASE() AS database_name"
      );
      const connectedDatabase = rows?.[0]?.database_name ?? "";
      if (connectedDatabase === "Princess" || !connectedDatabase.startsWith(namePrefix)) {
        throw new Error(`Unsafe World Boss test database: ${connectedDatabase}`);
      }

      await mysql.migrate.latest({
        directory: path.resolve(__dirname, "../../../migrations"),
      });
      await minigameLevelSeeder.seed(mysql);
      return connectedDatabase;
    } catch (error) {
      try {
        await teardown();
      } catch (cleanupError) {
        if (error instanceof Error) Object.assign(error, { cleanupError });
      }
      throw error;
    }
  }

  return { mysql, databaseName, namePrefix, setup, teardown };
}

function whereLiteralPrefix(
  query: Knex.QueryBuilder,
  column: string,
  prefix: string
): Knex.QueryBuilder {
  return query.whereRaw("LEFT(??, ?) = ?", [column, prefix.length, prefix]);
}

type RowId = number | string;

export async function deleteSeasonTree(mysql: Knex, ids: readonly RowId[]): Promise<void> {
  if (ids.length === 0) return;
  await mysql("world_boss_score_event").whereIn("season_id", ids).del();
  await mysql("world_boss_round_effect").whereIn("season_id", ids).del();
  await mysql("world_boss_season_reward").whereIn("season_id", ids).del();
  await mysql("world_boss_contribution").whereIn("season_id", ids).del();
  const roster: { id: RowId }[] = await mysql("world_boss_season_boss")
    .whereIn("season_id", ids)
    .select("id");
  const rosterIds = roster.map(row => row.id);
  if (rosterIds.length > 0) {
    await mysql("world_boss_round").whereIn("season_boss_id", rosterIds).del();
    await mysql("world_boss_season_boss").whereIn("id", rosterIds).del();
  }
  await mysql("world_boss_season").whereIn("id", ids).del();
}

export async function cleanupByPrefix(mysql: Knex, prefix = PREFIX): Promise<void> {
  const seasons: { id: RowId }[] = await whereLiteralPrefix(
    mysql("world_boss_season"),
    "name",
    prefix
  ).select("id");
  await deleteSeasonTree(
    mysql,
    seasons.map(row => row.id)
  );
  await whereLiteralPrefix(mysql("world_boss"), "name", prefix).del();
}
