import characterInfo from "../../../../doc/characterInfo.json";

/** One entry of doc/characterInfo.json; the fields nobody reads yet are left out. */
export interface CharacterInfo {
  unitId: string;
  Name: string;
  Star: number;
}

const characters: readonly CharacterInfo[] = characterInfo;
let characterIds: number[] | null = null;

/** Every character, as a copy the caller may change. */
export function getDatas(): CharacterInfo[] {
  return structuredClone([...characters]);
}

/** @returns the index of the character, -1 when there is none */
export function findIndex(unitId: number): number {
  characterIds ??= characters.map(character => parseInt(character.unitId));
  return characterIds.indexOf(unitId);
}

export function find(unitId: number): CharacterInfo | null {
  return characters[findIndex(unitId)] ?? null;
}
