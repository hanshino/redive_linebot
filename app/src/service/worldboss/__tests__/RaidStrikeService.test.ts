import {
  createWorldBossTestDatabase,
  SETUP_TIMEOUT_MS,
} from "../../../../__tests__/helpers/worldBossFixture";
import { RAID_CAST } from "../raidCast";
import { powerOf } from "../raidRules";
import { solve } from "../raidSolver";
import * as AchievementEngineService from "../../achievement/AchievementEngineService";
import { deleteBoss } from "../WorldBossCatalogService";
import { createRaidEventService, getDailyRanking, getEventRanking } from "../RaidEventService";
import { createRaidStrikeService, type StrikeOutcome } from "../RaidStrikeService";

const testDatabase = createWorldBossTestDatabase("raid");
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({
  // Read when a query runs: the imports below load before testDatabase exists.
  get mysql() {
    return testDatabase.mysql;
  },
}));
jest.setTimeout(SETUP_TIMEOUT_MS);

const START = "2027-01-01"; // a Friday
let now = new Date("2026-12-30T04:00:00Z");
const clock = (): Date => new Date(now);
const events = createRaidEventService({ clock });
const { strike } = createRaidStrikeService({ clock });

/** Noon in Taipei on the nth day of the event, 1 is the first. */
function goToDay(day: number): string {
  now = new Date(Date.parse(`${START}T04:00:00Z`) + (day - 1) * 86400000);
  return now.toISOString().slice(0, 10);
}

let bossId = 0;
let eventId = 0;

async function own(userId: string, star = 5, count = RAID_CAST.length): Promise<void> {
  const pool: { ID: number; Name: string }[] = await mysql("gacha_pool").select("ID", "Name");
  const names = RAID_CAST.slice(0, count).map(({ name }) => name);
  await mysql("inventory").insert(
    pool
      .filter(({ Name }) => names.includes(Name))
      .map(({ ID }) => ({ userId, itemId: ID, star, note: "test" }))
  );
}

async function trio(from = 0): Promise<number[]> {
  const today = await events.getToday();
  const trial = today?.trialUnitIds ?? [];
  // Not trial characters, so ownership and stars count.
  return RAID_CAST.map(({ unitId }) => unitId)
    .filter(id => !trial.includes(id))
    .slice(from * 3, from * 3 + 3);
}

const codeOf = (result: PromiseSettledResult<StrikeOutcome>): string =>
  result.status === "rejected" ? String((result.reason as { code?: unknown }).code) : "ok";

beforeAll(async () => {
  await testDatabase.setup();
  [bossId = 0] = await mysql("world_boss").insert({ name: "大王", hp_weight: 1 });
  await mysql("gacha_pool").insert(
    RAID_CAST.map(({ name }) => ({
      Name: name,
      HeadImage_Url: "",
      Star: 3,
      Rate: "1%",
      Is_Princess: 1,
      Tag: "",
    }))
  );
  eventId = await events.createEvent({ name: "第一期", start_date: START, boss_id: bossId });
});

beforeEach(async () => {
  for (const table of ["raid_strike_unit", "raid_strike", "raid_daily_result", "inventory"]) {
    await mysql(table).del();
  }
  await mysql("raid_boss").update({ damage_taken: 0, defeated_at: null });
  goToDay(1);
});

afterAll(async () => {
  await testDatabase.teardown();
});

describe("createEvent", () => {
  test("lays out ten days: seven scouts and one final boss, with the best answer of each", async () => {
    const days = await mysql("raid_day").orderBy("date").select();
    const bosses = await mysql("raid_boss").orderBy("position").select();
    expect(days).toHaveLength(10);
    expect(bosses).toHaveLength(8);
    expect(days.map(day => day.boss_id)).toEqual([
      ...bosses.map(boss => boss.id),
      bosses[7].id,
      bosses[7].id,
    ]);
    const today = await events.getToday();
    if (!today) throw new Error("closed");
    const cast = RAID_CAST.map(character => ({ character, power: 1 }));
    expect(days[0].best_damage).toBe(solve(cast, today.puzzle)?.total);
  });

  test.each([
    ["INVALID_NAME", { name: " " }],
    ["INVALID_END_DATE", { end_date: "2027-01-23" }], // a Saturday
    ["INVALID_END_DATE", { end_date: "2027-01-10" }], // before it starts
    ["INVALID_START_DATE", { start_date: "2026-12-25" }], // past
    ["INVALID_START_DATE", { start_date: "2027-02-31" }],
    ["INVALID_BOSS", { boss_id: 999999 }],
    ["INVALID_FEATURED_UNITS", { featured_unit_ids: [1] }],
    ["EVENT_OVERLAP", { start_date: "2027-01-08" }],
  ])("rejects %s %j", async (code, fields) => {
    const input = { name: "第二期", start_date: "2027-01-15", boss_id: bossId, ...fields };
    await expect(events.createEvent(input)).rejects.toMatchObject({ code });
  });

  test("its final boss can no longer be deleted from the catalog", async () => {
    await expect(deleteBoss(bossId)).rejects.toMatchObject({ code: "BOSS_IN_USE" });
  });

  test("of two events created at once for the same days, one is kept", async () => {
    const input = { name: "同時", start_date: "2027-02-05", boss_id: bossId };
    const results = await Promise.allSettled([
      events.createEvent(input),
      events.createEvent(input),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { code: "EVENT_OVERLAP" },
    });
  });
});

describe("strike", () => {
  test("records the damage for the player and the boss", async () => {
    await own("U1", 1);
    const unitIds = await trio();
    const outcome = await strike({ userId: "U1", date: START, unitIds });
    const daily = await mysql("raid_daily_result").where({ user_id: "U1" }).first();
    const [boss] = await mysql("raid_boss").where({ position: 1 });

    expect(outcome.strikeNo).toBe(1);
    expect(daily).toMatchObject({ strikes: 1, damage: outcome.damage });
    // One star counts for the damage, never for the puzzle.
    expect(outcome.damage / Number(daily.puzzle_damage)).toBeCloseTo(powerOf(1), 3);
    expect(boss.damage_taken).toBe(outcome.damage);
    expect(outcome.boss.remainingHp).toBe(outcome.boss.maxHp - outcome.damage);
    expect(await mysql("raid_strike_unit").orderBy("slot").pluck("unit_id")).toEqual(unitIds);
  });

  test("tells the achievements about the strike, with the day's puzzle points so far", async () => {
    const evaluate = jest.spyOn(AchievementEngineService, "evaluate");
    try {
      await own("U1", 1);
      const first = await strike({ userId: "U1", date: START, unitIds: await trio(0) });
      const second = await strike({ userId: "U1", date: START, unitIds: await trio(1) });
      await expect(strike({ userId: "U1", date: START, unitIds: [] })).rejects.toThrow();

      expect(evaluate.mock.calls).toEqual([
        ["U1", "boss_attack", { feature: "world_boss" }],
        ["U1", "raid_strike", { strikeNo: 1, dayPoints: expect.closeTo(first.points) as number }],
        ["U1", "boss_attack", { feature: "world_boss" }],
        [
          "U1",
          "raid_strike",
          { strikeNo: 2, dayPoints: expect.closeTo(first.points + second.points) as number },
        ],
      ]);
      // 全能玩家 counts the world boss as one of its four features.
      const progress = await mysql("user_achievement_progress as p")
        .join("achievements as a", "a.id", "p.achievement_id")
        .where({ "a.key": "social_all_features", "p.user_id": "U1" })
        .first("p.current_value");
      expect(progress).toEqual({ current_value: 1 });
    } finally {
      evaluate.mockRestore();
    }
  });

  test("a trial character needs no ownership and counts as five stars", async () => {
    const today = await events.getToday();
    const unitIds = today?.trialUnitIds.slice(0, 3);
    await strike({ userId: "U1", date: START, unitIds });
    const daily = await mysql("raid_daily_result").first();
    expect(daily.damage).toBe(daily.puzzle_damage);
  });

  test("three strikes a day, and again the next day", async () => {
    await own("U1");
    for (const n of [0, 1, 2]) {
      await strike({ userId: "U1", date: START, unitIds: await trio(n) });
    }
    const fourth = strike({ userId: "U1", date: START, unitIds: await trio(3) });
    await expect(fourth).rejects.toMatchObject({ code: "NO_STRIKES_LEFT" });

    const date = goToDay(2);
    const next = await strike({ userId: "U1", date, unitIds: await trio() });
    expect(next.strikeNo).toBe(1);
  });

  test("a character fights once a day, whatever its slot", async () => {
    await own("U1");
    const [a, b, c] = await trio(0);
    const [d, e] = await trio(1);
    await strike({ userId: "U1", date: START, unitIds: [a, b, c] });
    const again = strike({ userId: "U1", date: START, unitIds: [d, e, a] });
    await expect(again).rejects.toMatchObject({ code: "CHARACTER_USED" });
    await own("U2");
    await expect(strike({ userId: "U2", date: START, unitIds: [a, b, c] })).resolves.toMatchObject({
      strikeNo: 1,
    });
  });

  test("rejects a team the player cannot field, and leaves no trace", async () => {
    const [a, b] = await trio();
    const attempts: [string, unknown][] = [
      ["CHARACTER_NOT_OWNED", await trio()],
      ["INVALID_TEAM", [a, b]],
      ["INVALID_TEAM", [a, b, a]],
      ["INVALID_TEAM", [a, b, 1]],
      ["INVALID_TEAM", "abc"],
    ];
    for (const [code, unitIds] of attempts) {
      const attempt = strike({ userId: "U1", date: START, unitIds });
      await expect(attempt).rejects.toMatchObject({ code });
    }
    expect(await mysql("raid_strike")).toHaveLength(0);
    expect(await getDailyRanking("damage", START, 10)).toEqual([]);
    expect(await getEventRanking("damage", eventId, 10)).toEqual([]);
  });

  test("the day turns at midnight in Taipei", async () => {
    await own("U1");
    const unitIds = await trio();
    now = new Date("2027-01-01T15:59:59Z");
    await strike({ userId: "U1", date: START, unitIds });
    now = new Date("2027-01-01T16:00:00Z");
    const stale = strike({ userId: "U1", date: START, unitIds });
    await expect(stale).rejects.toMatchObject({ code: "RAID_DAY_CHANGED" });
    const fresh = strike({ userId: "U1", date: "2027-01-02", unitIds: await trio() });
    await expect(fresh).resolves.toMatchObject({ strikeNo: 1 });
  });

  test("is closed outside the event", async () => {
    const unitIds = await trio();
    const date = goToDay(11);
    expect(await events.getToday()).toBeNull();
    await expect(strike({ userId: "U1", date, unitIds })).rejects.toMatchObject({
      code: "RAID_CLOSED",
    });
  });

  test("the same team sent five times at once counts once", async () => {
    await own("U1");
    const unitIds = await trio();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => strike({ userId: "U1", date: START, unitIds }))
    );
    expect(results.map(codeOf).toSorted((x, y) => x.localeCompare(y))).toEqual([
      ...Array.from({ length: 4 }, () => "CHARACTER_USED"),
      "ok",
    ]);
    expect(await mysql("raid_strike")).toHaveLength(1);
  });

  test("rejected first strikes sent together do not cost the valid ones", async () => {
    await own("U1", 5, 30);
    const cannot = await trio(15);
    const teams = [cannot, await trio(0), cannot, await trio(1), cannot, await trio(2), cannot];
    const results = await Promise.allSettled(
      teams.map(unitIds => strike({ userId: "U1", date: START, unitIds }))
    );
    const codes = results.map(codeOf);
    expect(codes.filter(code => code === "ok")).toHaveLength(3);
    // Which of the two depends on who came first; a deadlock would be neither.
    for (const code of codes) {
      expect(["ok", "CHARACTER_NOT_OWNED", "NO_STRIKES_LEFT"]).toContain(code);
    }
  });

  test("five different teams at once still make three strikes", async () => {
    await own("U1");
    const teams = await Promise.all([0, 1, 2, 3, 4].map(n => trio(n)));
    const results = await Promise.allSettled(
      teams.map(unitIds => strike({ userId: "U1", date: START, unitIds }))
    );
    expect(results.map(codeOf).toSorted((x, y) => x.localeCompare(y))).toEqual([
      "NO_STRIKES_LEFT",
      "NO_STRIKES_LEFT",
      "ok",
      "ok",
      "ok",
    ]);
  });

  test("players striking together lose no damage, and each kill belongs to one of them", async () => {
    const users = ["U1", "U2", "U3", "U4", "U5", "U6"];
    for (const user of users) await own(user);
    await mysql("raid_boss").where({ position: 1 }).update({ base_hp: 50000 });
    const unitIds = await trio();
    const outcomes = await Promise.all(
      users.map(userId => strike({ userId, date: START, unitIds }))
    );
    const [boss] = await mysql("raid_boss").where({ position: 1 });
    expect(boss.damage_taken).toBe(outcomes.reduce((sum, { damage }) => sum + damage, 0));
    const kills = Math.floor(boss.damage_taken / 50000);
    expect(kills).toBeGreaterThan(0);
    expect(outcomes.filter(({ defeated }) => defeated)).toHaveLength(kills);
    expect(boss.defeated_at).toEqual(now);
  });

  test("a beaten boss stands up again with full HP, and each kill is counted", async () => {
    await own("U1");
    await mysql("raid_boss")
      .where({ position: 1 })
      .update({ base_hp: 100000, damage_taken: 99999 });
    const first = await strike({ userId: "U1", date: START, unitIds: await trio() });
    expect(first).toMatchObject({ defeated: true, boss: { kills: 1, maxHp: 100000, reward: 300 } });
    expect(first.boss.remainingHp).toBe(100000 - (first.damage - 1));
    await mysql("raid_boss").where({ position: 1 }).update({ damage_taken: 199999 });
    const at = now;
    now = new Date(now.getTime() + 60000);
    const second = await strike({ userId: "U1", date: START, unitIds: await trio(1) });
    expect(second).toMatchObject({ defeated: true, boss: { kills: 2, reward: 350 } });
    expect(second.boss.defeatedAt).toEqual(at); // the first kill keeps its time
  });

  test("defeated scouts weaken the final boss, whose damage carries over", async () => {
    await own("U1");
    await mysql("raid_boss").where("position", "<=", 2).update({ defeated_at: now });
    const first = await strike({ userId: "U1", date: goToDay(8), unitIds: await trio() });
    const second = await strike({ userId: "U1", date: goToDay(9), unitIds: await trio() });
    expect(first.boss).toMatchObject({ isFinal: true, maxHp: 3150000 });
    expect(second.boss.remainingHp).toBe(3150000 - first.damage - second.damage);
  });
});

describe("rankings", () => {
  async function result(user: string, day: number, damage: number, puzzle: number, at: string) {
    await mysql("raid_daily_result").insert({
      user_id: user,
      date: goToDay(day),
      strikes: 3,
      damage,
      puzzle_damage: puzzle,
      last_strike_at: new Date(at),
    });
  }

  test("a day ranks damage and puzzle apart, and a tie goes to whoever finished first", async () => {
    await result("late", 1, 500, 10, "2027-01-01T05:00:00Z");
    await result("early", 1, 500, 20, "2027-01-01T04:00:00Z");
    await result("solver", 1, 100, 30, "2027-01-01T06:00:00Z");
    const usersOf = async (board: "damage" | "puzzle") =>
      (await getDailyRanking(board, START, 10)).map(row => row.user_id);
    expect(await usersOf("damage")).toEqual(["early", "late", "solver"]);
    expect(await usersOf("puzzle")).toEqual(["solver", "early", "late"]);
  });

  test("an event adds up each player's best seven days", async () => {
    for (let day = 1; day <= 10; day += 1) {
      await result("daily", day, day * 10, 1, `2027-01-${String(day).padStart(2, "0")}T04:00:00Z`);
    }
    await result("once", 1, 491, 1, "2027-01-01T04:00:00Z");
    // 100 + 90 + ... + 40
    expect(await getEventRanking("damage", eventId, 10)).toEqual([
      { user_id: "once", score: 491 },
      { user_id: "daily", score: 490 },
    ]);
  });

  test("an event tie goes to whoever reached the score first", async () => {
    await result("a_late", 2, 500, 1, "2027-01-02T04:00:00Z");
    await result("b_early", 1, 500, 1, "2027-01-01T04:00:00Z");
    const ranking = await getEventRanking("damage", eventId, 10);
    expect(ranking.map(row => row.user_id)).toEqual(["b_early", "a_late"]);
  });

  test("the best possible answer of a day is worth 100 points", async () => {
    const day = await mysql("raid_day").where({ date: START }).first();
    await result("best", 1, 1, day.best_damage, "2027-01-01T04:00:00Z");
    expect(await getEventRanking("puzzle", eventId, 10)).toEqual([{ user_id: "best", score: 100 }]);
  });
});
