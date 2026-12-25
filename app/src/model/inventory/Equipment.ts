import { sql, type RawBuilder, type Selectable } from "kysely";
import { bound, queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { Equipment as EquipmentTable } from "../schema.generated";

export type EquipmentRow = Selectable<EquipmentTable>;
export type Slot = EquipmentRow["slot"];

const WRITABLE = [
  "name",
  "slot",
  "job_id",
  "rarity",
  "attributes",
  "description",
  "image_url",
] as const;
type WritableColumn = (typeof WRITABLE)[number];

/** What the admin API sends for an item. The values are bound as they came. */
export type EquipmentFields = Readonly<Partial<Record<WritableColumn, unknown>>>;

/** The columns `fields` names; what it leaves out stays out. An object is stored as its JSON. */
function toColumns(fields: EquipmentFields): Partial<Record<WritableColumn, RawBuilder<never>>> {
  const columns: Partial<Record<WritableColumn, RawBuilder<never>>> = {};
  for (const column of WRITABLE) {
    const value = fields[column];
    if (value === undefined) continue;
    columns[column] = bound(
      typeof value === "object" && value !== null ? JSON.stringify(value) : value
    );
  }
  return columns;
}

export async function all(trx?: Executor | null): Promise<EquipmentRow[]> {
  return await queryBuilder(trx).selectFrom("equipment").selectAll().execute();
}

export async function find(id: Id, trx?: Executor | null): Promise<EquipmentRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("equipment")
    .selectAll()
    .where("id", "=", bound<number>(id))
    .limit(1)
    .executeTakeFirst();
}

/** What a job can wear: the items for every job, and with a job id also that job's own. */
export async function findAvailableForJob(
  jobId?: number | null,
  trx?: Executor | null
): Promise<EquipmentRow[]> {
  const query = queryBuilder(trx).selectFrom("equipment").selectAll();
  if (jobId === undefined || jobId === null || jobId === 0) {
    return await query.where("job_id", "is", null).execute();
  }
  return await query
    .where(eb => eb.or([eb("job_id", "is", null), eb("job_id", "=", jobId)]))
    .execute();
}

/**
 * A column left out takes its default; MySQL refuses the row when it has none.
 * @returns the new item's id
 */
export async function create(fields: EquipmentFields, trx?: Executor | null): Promise<number> {
  const columns = toColumns(fields);
  const noValue = sql<never>`default`;
  const result = await queryBuilder(trx)
    .insertInto("equipment")
    .values({
      ...columns,
      name: columns.name ?? noValue,
      slot: columns.slot ?? noValue,
      attributes: columns.attributes ?? noValue,
    })
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** @returns how many rows were updated */
export async function update(
  id: Id,
  fields: EquipmentFields,
  trx?: Executor | null
): Promise<number> {
  const columns = toColumns(fields);
  if (Object.keys(columns).length === 0) throw new Error("No equipment column to update");
  const result = await queryBuilder(trx)
    .updateTable("equipment")
    .set(columns)
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** @returns how many rows were deleted */
export async function destroy(id: Id, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("equipment")
    .where("id", "=", bound<number>(id))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
