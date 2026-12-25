import * as Equipment from "../model/application/Equipment";
import type { EquipmentFields, EquipmentRow, Slot } from "../model/application/Equipment";
import * as PlayerEquipment from "../model/application/PlayerEquipment";
import type { InventoryRow } from "../model/application/PlayerEquipment";
import type { Id } from "../model/queryBuilder";
import { redis } from "../util/redis";

const VALID_SLOTS = ["weapon", "armor", "accessory"] as const satisfies readonly Slot[];
const BONUS_KEYS = [
  "atk_percent",
  "crit_rate",
  "cost_reduction",
  "exp_bonus",
  "gold_bonus",
] as const;
const CACHE_TTL = 60 * 60; // 1 hour

export interface EquippedItem {
  id: number;
  name: string | null;
  rarity: string | null;
  image_url: string | null;
  attributes: unknown;
}

/** What a player wears, by slot. */
export type EquippedItems = Record<Slot, EquippedItem | null>;
export type EquipmentBonuses = Record<(typeof BONUS_KEYS)[number], number>;

function isSlot(value: unknown): value is Slot {
  return VALID_SLOTS.some(slot => slot === value);
}

function fieldsOf(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null ? { ...value } : {};
}

// --- Admin CRUD ---

export async function all(): Promise<EquipmentRow[]> {
  return await Equipment.all();
}

export async function find(id: Id): Promise<EquipmentRow | undefined> {
  return await Equipment.find(id);
}

export async function findAvailableForJob(jobId?: number | null): Promise<EquipmentRow[]> {
  return await Equipment.findAvailableForJob(jobId);
}

/** @returns the new item's id */
export async function create(fields: EquipmentFields): Promise<number> {
  return await Equipment.create(fields);
}

/** @returns how many items were updated */
export async function update(id: Id, fields: EquipmentFields): Promise<number> {
  await redis.del(`equipment:${String(id)}`);
  return await Equipment.update(id, fields);
}

/** @returns how many items were deleted */
export async function destroy(id: Id): Promise<number> {
  await redis.del(`equipment:${String(id)}`);
  return await Equipment.destroy(id);
}

// --- Player Equipment ---

const isTextOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

function isEquippedItem(value: unknown): value is EquippedItem {
  const { id, name, rarity, image_url: imageUrl } = fieldsOf(value);
  return (
    typeof id === "number" && isTextOrNull(name) && isTextOrNull(rarity) && isTextOrNull(imageUrl)
  );
}

function isEquippedItems(value: unknown): value is EquippedItems {
  const items = fieldsOf(value);
  return VALID_SLOTS.every(slot => items[slot] === null || isEquippedItem(items[slot]));
}

/** Everything a player wears, with caching. */
export async function getPlayerEquipment(userId: string): Promise<EquippedItems> {
  const cacheKey = `playerEquipment:${userId}`;
  const cached = await redis.get(cacheKey);
  if (cached !== null && cached !== "") {
    const items: unknown = JSON.parse(cached);
    if (isEquippedItems(items)) return items;
  }

  const rows = await PlayerEquipment.getByUserId(userId);

  const result: EquippedItems = { weapon: null, armor: null, accessory: null };
  for (const row of rows) {
    const attributes: unknown =
      typeof row.attributes === "string" ? JSON.parse(row.attributes) : row.attributes;
    result[row.slot] = {
      id: row.equipment_id,
      name: row.name,
      rarity: row.rarity,
      image_url: row.image_url,
      attributes,
    };
  }

  await redis.set(cacheKey, JSON.stringify(result), {
    expiration: { type: "EX", value: CACHE_TTL },
  });
  return result;
}

/** Equip an item from player's inventory. Validates ownership. */
export async function equip(
  userId: string,
  equipmentId: unknown
): Promise<{ slot: Slot; equipment: EquipmentRow }> {
  const equipment =
    typeof equipmentId === "number" || typeof equipmentId === "string"
      ? await Equipment.find(equipmentId)
      : undefined;
  if (!equipment) throw new Error("裝備不存在");

  const { id, slot } = equipment;
  if (!isSlot(slot)) throw new Error("無效的裝備欄位");

  // Unequip current item in the same slot first
  await PlayerEquipment.unequipSlot(userId, slot);

  await PlayerEquipment.equipItem(userId, id, slot);
  await redis.del(`playerEquipment:${userId}`);

  return { slot, equipment };
}

/** Unequip a slot. Item goes back to inventory. */
export async function unequip(userId: string, slot: unknown): Promise<void> {
  if (!isSlot(slot)) throw new Error("無效的裝備欄位");

  await PlayerEquipment.unequipSlot(userId, slot);
  await redis.del(`playerEquipment:${userId}`);
}

/** Get player's unequipped inventory items. */
export async function getInventory(userId: string): Promise<InventoryRow[]> {
  return await PlayerEquipment.getInventory(userId);
}

/** Add an equipment item to player's inventory. */
export async function addToInventory(userId: string, equipmentId: number): Promise<EquipmentRow> {
  const equipment = await Equipment.find(equipmentId);
  if (!equipment) throw new Error("裝備不存在");

  const hasItem = await PlayerEquipment.hasItem(userId, equipmentId);
  if (hasItem) throw new Error("已擁有此裝備");

  await PlayerEquipment.addToInventory(userId, equipmentId);
  return equipment;
}

/** Calculate total equipment bonuses for a user. */
export async function getEquipmentBonuses(userId: string): Promise<EquipmentBonuses> {
  const equipped = await getPlayerEquipment(userId);

  const bonuses: EquipmentBonuses = {
    atk_percent: 0,
    crit_rate: 0,
    cost_reduction: 0,
    exp_bonus: 0,
    gold_bonus: 0,
  };

  for (const slot of VALID_SLOTS) {
    const attributes = fieldsOf(equipped[slot]?.attributes);
    for (const key of BONUS_KEYS) {
      // An admin may have stored a number as text.
      const bonus = Number(attributes[key]);
      if (Number.isFinite(bonus)) bonuses[key] += bonus;
    }
  }

  return bonuses;
}
