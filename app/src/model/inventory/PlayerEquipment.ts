import { sql, type Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type {
  Equipment as EquipmentTable,
  PlayerEquipment as PlayerEquipmentTable,
} from "../schema.generated";

type EquipmentColumns = Pick<
  Selectable<EquipmentTable>,
  "name" | "rarity" | "attributes" | "image_url" | "job_id" | "description"
>;
type Slot = Selectable<EquipmentTable>["slot"];

/** An item a player holds, with what it is. */
export type EquippedRow = Selectable<PlayerEquipmentTable> & {
  [Column in keyof EquipmentColumns]: EquipmentColumns[Column] | null;
};
/** As above; `slot` is the slot the item is made for. */
export type InventoryRow = Omit<EquippedRow, "slot"> & { slot: Slot | null };

const EQUIPMENT_COLUMNS = [
  "equipment.name",
  "equipment.rarity",
  "equipment.attributes",
  "equipment.image_url",
  "equipment.job_id",
  "equipment.description",
] as const;

const NOW = sql<Date>`CURRENT_TIMESTAMP`;

/** What the player wears. */
export async function getByUserId(userId: string, trx?: Executor | null): Promise<EquippedRow[]> {
  return await queryBuilder(trx)
    .selectFrom("player_equipment")
    .leftJoin("equipment", "player_equipment.equipment_id", "equipment.id")
    .selectAll("player_equipment")
    .select(EQUIPMENT_COLUMNS)
    .where("player_equipment.user_id", "=", userId)
    .where("player_equipment.is_equipped", "=", 1)
    .execute();
}

/** @throws when the player does not have the item in their inventory */
export async function equipItem(
  userId: string,
  equipmentId: number,
  slot: Slot,
  trx?: Executor | null
): Promise<void> {
  const result = await queryBuilder(trx)
    .updateTable("player_equipment")
    .set({ is_equipped: 1, slot, updated_at: NOW })
    .where("user_id", "=", userId)
    .where("equipment_id", "=", equipmentId)
    .where("is_equipped", "=", 0)
    .executeTakeFirstOrThrow();
  if (result.numUpdatedRows === 0n) throw new Error("背包中找不到該裝備");
}

/** @returns how many rows were updated */
export async function unequipSlot(
  userId: string,
  slot: Slot,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("player_equipment")
    .set({ is_equipped: 0, updated_at: NOW })
    .where("user_id", "=", userId)
    .where("slot", "=", slot)
    .where("is_equipped", "=", 1)
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/** What the player holds but does not wear. */
export async function getInventory(userId: string, trx?: Executor | null): Promise<InventoryRow[]> {
  return await queryBuilder(trx)
    .selectFrom("player_equipment")
    .leftJoin("equipment", "player_equipment.equipment_id", "equipment.id")
    .select([
      "player_equipment.id",
      "player_equipment.user_id",
      "player_equipment.equipment_id",
      "player_equipment.created_at",
      "player_equipment.updated_at",
      "player_equipment.is_equipped",
      ...EQUIPMENT_COLUMNS,
      "equipment.slot",
    ])
    .where("player_equipment.user_id", "=", userId)
    .where("player_equipment.is_equipped", "=", 0)
    .execute();
}

export async function addToInventory(
  userId: string,
  equipmentId: number,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("player_equipment")
    .values({ user_id: userId, equipment_id: equipmentId, slot: "weapon", is_equipped: 0 })
    .execute();
}

export async function hasItem(
  userId: string,
  equipmentId: number,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("player_equipment")
    .select("id")
    .where("user_id", "=", userId)
    .where("equipment_id", "=", equipmentId)
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
