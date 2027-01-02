import type { Bonus, Character, Fighter, Move, Strike, Team, Trait, Weakness } from "./raidRules";
import { ANSWERS, powerOf, strike, type Puzzle } from "./raidRules";
import type { RaidRosterEntry } from "@/types/api";

// 世界王的用詞、頭像與試算。規則本身在 raidRules.ts（後端同一份的複本）。

export const WEAKNESS: Record<Weakness, string> = {
  magic: "魔法",
  physical: "物理",
  front: "前衛",
};
export const MOVE: Record<Move, string> = { smash: "重擊", shield: "護盾", charge: "蓄力" };
export const TRAIT: Record<Trait, string> = {
  guard: "守護",
  break: "破盾",
  interrupt: "打斷",
  opener: "先鋒",
  finisher: "壓軸",
  linker: "牽線",
  loner: "獨行",
  resonance: "共鳴",
};
export const TRAIT_HELP: [Trait, string][] = [
  ["opener", "站 1 號位，自己 +40%"],
  ["finisher", "站 3 號位，自己 +40%"],
  ["linker", "自己有同公會隊友時，全隊公會加成加倍"],
  ["loner", "隊裡沒有同公會，自己 +30%"],
  ["resonance", "三隻都是物理或都是魔法，自己 +30%"],
  ["guard", "擋重擊"],
  ["break", "擋護盾"],
  ["interrupt", "擋蓄力"],
];
export const BONUS: Record<Bonus, string> = {
  weakness: "弱點",
  link: "公會",
  opener: "先鋒",
  finisher: "壓軸",
  loner: "獨行",
  resonance: "共鳴",
};

export const STRIKE_ERRORS: Record<string, string> = {
  RAID_DAY_CHANGED: "已經換日了，題目也換了，重新排一隊吧",
  RAID_CLOSED: "這一期已經結束了",
  NO_STRIKES_LEFT: "今天的三刀都出完了",
  CHARACTER_USED: "有角色今天已經出戰過，換一隻吧",
  CHARACTER_NOT_OWNED: "有角色已經不在你手上，換一隻吧",
};

export const whole = (n: number) => Math.round(n).toLocaleString("en-US");

/** 惠理子沒有 3 星頭像 */
const HEAD_EXCEPTIONS: Record<number, number> = { 102701: 102711 };
export const headOf = (unitId: number) =>
  `https://chieru.hanshino.dev/assets/units/head/${HEAD_EXCEPTIONS[unitId] ?? unitId + 30}.png`;

/** 三個號位，null 是還沒放 */
export type Slots = (number | null)[];
export const EMPTY: Slots = [null, null, null];
export type Roster = Map<number, RaidRosterEntry>;

export const fighterOf = (entry: RaidRosterEntry): Fighter => ({
  character: entry,
  power: powerOf(entry.star),
});

// 空號位：不同類型也沒有特質，不會觸發或湊成任何加成
const blank = (slot: number): Fighter => ({
  character: {
    unitId: -1 - slot,
    name: "",
    attackType: "none" as Character["attackType"],
    position: "none" as Character["position"],
    guild: null,
    attack: 0,
    trait: "none" as Trait,
  },
  power: 1,
});

/** 照目前的排法試算，空著的號位不算 */
export function preview(slots: Slots, roster: Roster, puzzle: Puzzle): Strike {
  const team = slots.map((id, slot) => {
    const entry = id === null ? undefined : roster.get(id);
    return entry ? fighterOf(entry) : blank(slot);
  });
  return strike(team as unknown as Team, puzzle);
}

/** 這隻角色的特質在這個號位有沒有作用 */
export function works(entry: RaidRosterEntry, slot: number, result: Strike, puzzle: Puzzle) {
  const { trait } = entry;
  const bonuses = result.hits[slot].bonuses;
  if (trait === ANSWERS[puzzle.move]) return slot <= puzzle.slot;
  if (trait === "linker") return bonuses.includes("link");
  return (bonuses as string[]).includes(trait);
}
