// 世界王 v3 一刀的規則（docs/plans/worldboss-v3.md）。純計算：同樣的隊伍、順序與題目，傷害一定相同。
// frontend/src/pages/Worldboss/raidRules.ts 是這個檔案的複本，讓選角畫面能即時標示加成。
// 改這裡之後要重新複製；raidRules.test.ts 會檢查兩份相同。

export type AttackType = "physical" | "magic";
export type Position = "front" | "middle" | "back";
export type Trait =
  | "guard" // 守護：擋重擊
  | "break" // 破盾：擋護盾
  | "interrupt" // 打斷：擋蓄力
  | "opener" // 先鋒：1 號位變強
  | "finisher" // 壓軸：3 號位變強
  | "linker" // 牽線：全隊連攜加倍
  | "loner" // 獨行：沒有同公會隊友時變強
  | "resonance"; // 共鳴：全隊同為物理或魔法時變強

export interface Character {
  unitId: number;
  name: string;
  attackType: AttackType;
  position: Position;
  /** null 代表沒有公會，不會有連攜 */
  guild: string | null;
  attack: number;
  trait: Trait;
}

/** 上場的角色。power 是升星與強化的係數，5 星、沒有強化為 1。 */
export interface Fighter {
  character: Character;
  power: number;
}

/** 依 1、2、3 號位排列 */
export type Team = readonly [Fighter, Fighter, Fighter];

export type Weakness = "magic" | "physical" | "front";
export type Move = "smash" | "shield" | "charge"; // 重擊、護盾、蓄力
export type Slot = 0 | 1 | 2;

export interface Puzzle {
  weakness: Weakness;
  move: Move;
  /** 招式打的號位，0 是 1 號位 */
  slot: Slot;
}

export type Bonus = "weakness" | "link" | "opener" | "finisher" | "loner" | "resonance";

export interface Hit {
  unitId: number;
  damage: number;
  /** 觸發的加成，給畫面標示 */
  bonuses: Bonus[];
  /** 被招式打中而且沒擋下 */
  struck: boolean;
}

export interface Strike {
  damage: number;
  hits: Hit[];
  /** 隊伍擋下了招式 */
  blocked: boolean;
}

export const WEAKNESSES: readonly Weakness[] = ["magic", "physical", "front"];
export const MOVES: readonly Move[] = ["smash", "shield", "charge"];
export const SLOTS: readonly Slot[] = [0, 1, 2];

/** 27 種題目 */
export const PUZZLES: readonly Puzzle[] = WEAKNESSES.flatMap(weakness =>
  MOVES.flatMap(move => SLOTS.map(slot => ({ weakness, move, slot })))
);

export const WEAKNESS_BONUS = 0.7;
const SLOT_BONUS = 0.4;
const LONER_BONUS = 0.3;
const RESONANCE_BONUS = 0.3;
/** 依同隊有幾個同公會的隊友 */
const LINK_BONUS = [0, 0.15, 0.3] as const;
const LINKER_MULTIPLIER = 2;
const STRUCK_MULTIPLIER = 0.5;
/** 顯示與計分用的倍率，讓傷害是好看的整數 */
const DAMAGE_SCALE = 100;

/** 各招式由哪個特質擋下 */
export const ANSWERS: Readonly<Record<Move, Trait>> = {
  smash: "guard",
  shield: "break",
  charge: "interrupt",
};

const STAR_POWER = [0.78, 0.83, 0.89, 0.94, 1] as const;
export const MAX_ENHANCE = 5;
const ENHANCE_STEP = 0.02;

/** 升星與強化的係數；只有 5 星能強化。 */
export function powerOf(star: number, enhance = 0): number {
  const base = STAR_POWER[star - 1];
  if (base === undefined) throw new RangeError(`star must be 1 to 5, got ${String(star)}`);
  if (!Number.isInteger(enhance) || enhance < 0 || enhance > MAX_ENHANCE) {
    throw new RangeError(`enhance must be 0 to ${String(MAX_ENHANCE)}, got ${String(enhance)}`);
  }
  if (enhance > 0 && star !== STAR_POWER.length) {
    throw new RangeError("only a 5 star character can be enhanced");
  }
  return base + enhance * ENHANCE_STEP;
}

/** 今日弱點是否對上這隻角色 */
export function isWeak({ attackType, position }: Character, weakness: Weakness): boolean {
  return weakness === "front" ? position === "front" : attackType === weakness;
}

function guildMates(team: Team, { character }: Fighter): number {
  if (character.guild === null) return 0;
  return team.filter(other => other.character.guild === character.guild).length - 1;
}

/** 一刀的結果。隊伍必須是三隻不同的角色。 */
export function strike(team: Team, puzzle: Puzzle): Strike {
  if (new Set(team.map(fighter => fighter.character.unitId)).size !== team.length) {
    throw new Error("a team needs three different characters");
  }
  const answer = ANSWERS[puzzle.move];
  const blocked = team.some(
    ({ character }, slot) => slot <= puzzle.slot && character.trait === answer
  );
  const linked = team.some(
    fighter => fighter.character.trait === "linker" && guildMates(team, fighter) > 0
  );
  const oneType = team.every(
    ({ character }) => character.attackType === team[0].character.attackType
  );

  const hits = team.map((fighter, slot): Hit => {
    const { character, power } = fighter;
    const { trait } = character;
    const mates = guildMates(team, fighter);
    const bonuses: Bonus[] = [];
    let multiplier = 1;
    const add = (bonus: Bonus, value: number): void => {
      bonuses.push(bonus);
      multiplier += value;
    };

    if (isWeak(character, puzzle.weakness)) add("weakness", WEAKNESS_BONUS);
    if (mates > 0) add("link", (LINK_BONUS[mates] ?? 0) * (linked ? LINKER_MULTIPLIER : 1));
    if (trait === "opener" && slot === 0) add("opener", SLOT_BONUS);
    if (trait === "finisher" && slot === 2) add("finisher", SLOT_BONUS);
    if (trait === "loner" && mates === 0) add("loner", LONER_BONUS);
    if (trait === "resonance" && oneType) add("resonance", RESONANCE_BONUS);

    const struck = slot === puzzle.slot && !blocked;
    if (struck) multiplier *= STRUCK_MULTIPLIER;
    return {
      unitId: character.unitId,
      damage: Math.round(character.attack * power * multiplier * DAMAGE_SCALE),
      bonuses,
      struck,
    };
  });

  return { damage: hits.reduce((sum, hit) => sum + hit.damage, 0), hits, blocked };
}

const SLOT_ORDER: Partial<Record<Trait, number>> = { opener: -1, finisher: 1 };

/** 一隻角色在這一題的強弱，不看特質與隊友 */
export function strengthOf({ character, power }: Fighter, puzzle: Puzzle): number {
  return character.attack * power * (1 + (isWeak(character, puzzle.weakness) ? WEAKNESS_BONUS : 0));
}

/**
 * 一鍵推薦：今天最強的角色，強弱平均分給剩下的幾刀，先鋒排前、壓軸排後。故意不管招式與連攜，
 * 那是留給玩家自己解的部分。角色不夠時為 null。
 */
export function recommend(
  fighters: readonly Fighter[],
  puzzle: Puzzle,
  strikes = 3
): Team[] | null {
  const order = ({ character }: Fighter): number => SLOT_ORDER[character.trait] ?? 0;
  const ranked = [...fighters].sort(
    (left, right) => strengthOf(right, puzzle) - strengthOf(left, puzzle)
  );
  const teams: Team[] = [];
  for (let index = 0; index < strikes; index += 1) {
    const first = ranked[index];
    const second = ranked[2 * strikes - 1 - index];
    const third = ranked[2 * strikes + index];
    if (!first || !second || !third) return null;
    const team: [Fighter, Fighter, Fighter] = [first, second, third];
    teams.push(team.sort((left, right) => order(left) - order(right)));
  }
  return teams;
}
