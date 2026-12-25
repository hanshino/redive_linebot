import { knex, type Knex } from "knex";

/** Opens the SQLite file at `filename`. */
export function openSqlite(filename: string): Knex {
  return knex({
    client: "better-sqlite3",
    connection: { filename },
    useNullAsDefault: true,
  });
}
