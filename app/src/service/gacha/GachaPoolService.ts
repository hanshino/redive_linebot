import * as GachaPool from "../../model/gacha/GachaPool";
import type {
  CharacterFields,
  PoolCharacter,
  PrincessCharacter,
} from "../../model/gacha/GachaPool";
import type { Id } from "../../model/queryBuilder";
import { filterPool } from "./gachaDrawUtil";

/** Every character, whatever pool it is in. */
export async function listCharacters(): Promise<PoolCharacter[]> {
  return await GachaPool.getDatabasePool();
}

/** The characters a draw with `tag` is made from. */
export async function loadPool(tag: string | undefined): Promise<PoolCharacter[]> {
  return filterPool(await GachaPool.getDatabasePool(), tag);
}

export async function listPrincessCharacters(): Promise<PrincessCharacter[]> {
  return await GachaPool.getPrincessCharacter();
}

/** 公主池的角色總數 */
export async function countPrincessCharacters(): Promise<number | string> {
  return await GachaPool.getPrincessCharacterCount();
}

export async function insertCharacter(fields: CharacterFields): Promise<void> {
  await GachaPool.insertNewData(fields);
}

export async function updateCharacter(id: Id, fields: CharacterFields): Promise<void> {
  await GachaPool.updateData(id, fields);
}

export async function deleteCharacter(id: Id): Promise<void> {
  await GachaPool.deleteData(id);
}
