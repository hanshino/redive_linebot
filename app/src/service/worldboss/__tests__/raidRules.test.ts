import { RAID_CAST } from "../raidCast";
import {
  MAX_ENHANCE,
  powerOf,
  PUZZLES,
  strike,
  type Character,
  type Fighter,
  type Puzzle,
  type Team,
} from "../raidRules";

let nextId = 1;
function fighter(fields: Partial<Character> = {}, power = 1): Fighter {
  const unitId = nextId++;
  return {
    character: {
      unitId,
      name: `角色${String(unitId)}`,
      attackType: "physical",
      position: "back",
      guild: null,
      attack: 100,
      trait: "guard",
      ...fields,
    },
    power,
  };
}
function named(name: string): Fighter {
  const character = RAID_CAST.find(candidate => candidate.name === name);
  if (!character) throw new Error(name);
  return { character, power: 1 };
}
const damages = (team: Team, puzzle: Puzzle): number[] =>
  strike(team, puzzle).hits.map(hit => hit.damage);

/** 不會對上任何弱點，招式打 3 號位，守護擋得住 */
const PLAIN: Puzzle = { weakness: "magic", move: "smash", slot: 2 };

describe("strike", () => {
  test("the worked example of the spec: guarding the finisher beats a stronger team", () => {
    const guarded = strike([named("可可蘿"), named("貪吃佩可"), named("凱留")], PLAIN);
    const open = strike([named("可可蘿"), named("雪菲"), named("凱留")], PLAIN);

    expect(Math.round(guarded.damage / 100)).toBe(543);
    expect(guarded.blocked).toBe(true);
    expect(Math.round(open.damage / 100)).toBe(460);
    expect(open.hits.map(hit => hit.struck)).toEqual([false, false, true]);
  });

  test.each([
    ["magic", { attackType: "magic" }],
    ["physical", { attackType: "physical" }],
    ["front", { position: "front", attackType: "magic" }],
  ] as const)("the %s weakness adds 70%", (weakness, fields) => {
    const other = { attackType: weakness === "physical" ? "magic" : "physical" } as const;
    const team: Team = [fighter(), fighter(other), fighter(fields)];
    const [, unmatched, matched] = damages(team, { ...PLAIN, weakness });
    expect([unmatched, matched]).toEqual([10000, 17000]);
  });

  test("the answering trait blocks at the struck slot or before it, never after", () => {
    const plain = { trait: "opener" } as const;
    const at = (slot: number): Team => {
      const team = [0, 1, 2].map(i => fighter({ trait: i === slot ? "break" : "finisher" }));
      return [team[0] ?? fighter(), team[1] ?? fighter(), team[2] ?? fighter()];
    };
    const puzzle: Puzzle = { weakness: "magic", move: "shield", slot: 1 };
    expect([0, 1, 2].map(slot => strike(at(slot), puzzle).blocked)).toEqual([true, true, false]);
    expect(damages([fighter(plain), fighter(plain), fighter(plain)], puzzle)).toEqual([
      14000, 5000, 10000,
    ]);
  });

  test.each([
    ["smash", "guard"],
    ["shield", "break"],
    ["charge", "interrupt"],
  ] as const)("%s is answered by %s only", (move, trait) => {
    const answers = (["guard", "break", "interrupt"] as const).filter(
      candidate =>
        strike(
          [
            fighter({ trait: candidate }),
            fighter({ trait: "opener" }),
            fighter({ trait: "opener" }),
          ],
          {
            ...PLAIN,
            move,
          }
        ).blocked
    );
    expect(answers).toEqual([trait]);
  });

  test("opener and finisher only count in their own slot", () => {
    const opener = fighter({ trait: "opener" });
    const finisher = fighter({ trait: "finisher" });
    const guard = fighter();
    expect(damages([opener, guard, finisher], PLAIN)).toEqual([14000, 10000, 14000]);
    expect(damages([guard, opener, finisher], PLAIN)).toEqual([10000, 10000, 14000]);
    expect(damages([finisher, guard, opener], PLAIN)).toEqual([10000, 10000, 10000]);
  });

  test("a guild link grows with its members and leaves outsiders alone", () => {
    const mate = (): Fighter => fighter({ guild: "美食殿堂" });
    expect(damages([mate(), mate(), fighter()], PLAIN)).toEqual([11500, 11500, 10000]);
    expect(damages([mate(), mate(), mate()], PLAIN)).toEqual([13000, 13000, 13000]);
    expect(damages([fighter(), fighter(), fighter()], PLAIN)).toEqual([10000, 10000, 10000]);
  });

  test("a linker doubles the link of the whole team, once, and only when it is linked itself", () => {
    const mate = (): Fighter => fighter({ guild: "美食殿堂" });
    const linker = (guild: string): Fighter => fighter({ guild, trait: "linker" });
    expect(damages([mate(), linker("美食殿堂"), mate()], PLAIN)).toEqual([16000, 16000, 16000]);
    expect(
      damages([mate(), linker("美食殿堂"), linker("美食殿堂")], { ...PLAIN, slot: 0 })
    ).toEqual([16000, 16000, 16000]);
    expect(damages([mate(), linker("破曉之星"), mate()], PLAIN)).toEqual([11500, 10000, 11500]);
  });

  test("a loner needs a team without a guild mate", () => {
    const loner = (guild: string | null): Fighter => fighter({ guild, trait: "loner" });
    const mate = fighter({ guild: "破曉之星" });
    expect(damages([loner("破曉之星"), mate, fighter()], PLAIN)[0]).toBe(11500);
    expect(damages([loner("美食殿堂"), mate, fighter()], PLAIN)[0]).toBe(13000);
    expect(damages([loner(null), loner(null), fighter()], PLAIN)).toEqual([13000, 13000, 10000]);
  });

  test("resonance needs three of one attack type", () => {
    const resonance = fighter({ trait: "resonance" });
    const magic = fighter({ attackType: "magic" });
    expect(damages([resonance, fighter(), fighter()], PLAIN)[0]).toBe(13000);
    expect(damages([resonance, fighter(), magic], PLAIN)[0]).toBe(10000);
  });

  test("bonuses add up, then power and the move multiply", () => {
    const finisher = fighter({ attackType: "magic", trait: "finisher" }, 1.1);
    const team: Team = [fighter({ trait: "opener" }), fighter({ trait: "opener" }), finisher];
    // 100 x 1.1 x (1 + 0.7 + 0.4) x 0.5
    expect(strike(team, PLAIN).hits[2]).toEqual({
      unitId: finisher.character.unitId,
      damage: 11550,
      bonuses: ["weakness", "finisher"],
      struck: true,
    });
  });

  test("the same character cannot fill two slots", () => {
    const twice = fighter();
    expect(() => strike([twice, fighter(), twice], PLAIN)).toThrow("three different characters");
  });
});

describe("powerOf", () => {
  test("stars, then enhancement on top of five stars up to +10%", () => {
    expect([1, 2, 3, 4, 5].map(star => powerOf(star))).toEqual([0.78, 0.83, 0.89, 0.94, 1]);
    expect(powerOf(5, MAX_ENHANCE)).toBeCloseTo(1.1);
  });

  test.each([
    [0, 0],
    [6, 0],
    [5, 6],
    [5, -1],
    [5, 1.5],
    [4, 1],
  ])("rejects star %p with enhance %p", (star, enhance) => {
    expect(() => powerOf(star, enhance)).toThrow(RangeError);
  });
});

test("there are 27 different puzzles", () => {
  expect(new Set(PUZZLES.map(puzzle => JSON.stringify(puzzle))).size).toBe(27);
});

test("the cast lists every character once, and every trait can be played", () => {
  expect(new Set(RAID_CAST.map(({ unitId }) => unitId)).size).toBe(RAID_CAST.length);
  expect(new Set(RAID_CAST.map(({ name }) => name)).size).toBe(RAID_CAST.length);
  expect(new Set(RAID_CAST.map(({ trait }) => trait)).size).toBe(8);
  expect(RAID_CAST.every(({ attack }) => attack > 0)).toBe(true);
});
