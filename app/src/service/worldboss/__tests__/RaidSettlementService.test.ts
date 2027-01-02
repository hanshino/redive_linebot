import {
  createWorldBossTestDatabase,
  SETUP_TIMEOUT_MS,
} from "../../../../__tests__/helpers/worldBossFixture";
import * as AchievementEngineService from "../../achievement/AchievementEngineService";
import * as SubscriptionServiceModule from "../../subscription/SubscriptionService";
import { firstFridayOf, openNextEvent } from "../RaidAutoOpenService";
import { runNightlyStrikes } from "../RaidAutoStrikeService";
import { createRaidEventService } from "../RaidEventService";
import { getYesterdayReward, settleFinishedBosses } from "../RaidSettlementService";
import { createRaidStrikeService } from "../RaidStrikeService";

const testDatabase = createWorldBossTestDatabase("raid_settle");
const mysql = testDatabase.mysql;
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return testDatabase.mysql;
  },
}));
jest.mock("../../subscription/SubscriptionService", () => ({
  hasEffect: jest.fn(),
  listUserIdsWithEffect: jest.fn(),
}));
const SubscriptionService = jest.mocked(SubscriptionServiceModule);
jest.setTimeout(SETUP_TIMEOUT_MS);

const START = "2027-01-01"; // a Friday
const noonOf = (day: number): Date =>
  new Date(Date.parse(`${START}T04:00:00Z`) + (day - 1) * 86400000);
const dateOf = (day: number): string => noonOf(day).toISOString().slice(0, 10);

let now = new Date("2026-12-28T04:00:00Z");
const clock = (): Date => new Date(now);
const events = createRaidEventService({ clock });
const strikes = createRaidStrikeService({ clock });
let bossId = 0;

beforeAll(async () => {
  await testDatabase.setup();
  [bossId = 0] = await mysql("world_boss").insert({ name: "大王", hp_weight: 1 });
});

beforeEach(async () => {
  await mysql("user_titles").del();
  await mysql("stone_ledger_entry").del();
  await mysql("stone_balance").del();
  for (const table of [
    "raid_strike_unit",
    "raid_strike",
    "raid_daily_result",
    "raid_day",
    "raid_boss",
    "raid_event",
  ]) {
    await mysql(table).del();
  }
  now = new Date("2026-12-28T04:00:00Z");
  await events.createEvent({ name: "第一期", start_date: START, boss_id: bossId });
});

afterAll(async () => {
  await testDatabase.teardown();
});

async function result(userId: string, day: number, damage: number, puzzle = 1): Promise<void> {
  await mysql("raid_daily_result").insert({
    user_id: userId,
    date: dateOf(day),
    strikes: damage > 0 ? 1 : 0,
    damage,
    puzzle_damage: puzzle,
    last_strike_at: noonOf(day),
  });
}

/** Of the base HP, which is at least what the boss really has. */
async function defeat(position: number, times = 1): Promise<void> {
  await mysql("raid_boss")
    .where({ position })
    .update({ damage_taken: mysql.raw("base_hp * ?", [times]), defeated_at: noonOf(position) });
}

const balances = async (): Promise<Record<string, number>> => {
  const rows: { user_id: string; balance: number }[] = await mysql("stone_balance").select();
  return Object.fromEntries(rows.map(row => [row.user_id, row.balance]));
};

describe("settleFinishedBosses", () => {
  test("pays whoever struck on the day of a defeated scout, after that day", async () => {
    await result("U1", 1, 100);
    await result("U2", 2, 100);
    await result("looked", 1, 0);
    await defeat(1);
    expect(await settleFinishedBosses(noonOf(1))).toEqual([]);
    expect(await settleFinishedBosses(noonOf(2))).toMatchObject([{ kills: 1, rewarded: 1 }]);
    expect(await balances()).toEqual({ U1: 300 });
  });

  test("tells a player what yesterday's boss paid, on that day only", async () => {
    await result("U1", 1, 100);
    await result("U1", 2, 100);
    await defeat(1);
    expect(await getYesterdayReward("U1", noonOf(2))).toBeNull(); // not settled yet
    await settleFinishedBosses(noonOf(3));
    expect(await getYesterdayReward("U1", noonOf(2))).toMatchObject({
      kills: 1,
      amount: 300,
    });
    expect(await getYesterdayReward("U1", noonOf(3))).toMatchObject({
      kills: 0,
      amount: 100,
    });
    expect(await getYesterdayReward("U2", noonOf(2))).toBeNull();
    expect(await getYesterdayReward("U1", noonOf(4))).toBeNull();
  });

  test("every kill after the first pays everyone who struck a little more, up to a limit", async () => {
    await result("U1", 1, 100);
    await result("U2", 2, 100);
    await result("U3", 9, 100);
    await defeat(1, 3);
    await defeat(2, 9);
    await settleFinishedBosses(noonOf(3));
    expect(await balances()).toEqual({ U1: 400, U2: 500 });
    expect(await getYesterdayReward("U1", noonOf(2))).toMatchObject({ kills: 3, amount: 400 });
    // Two scouts down: the final boss has 10% less than its base HP, so two bases are two kills.
    await defeat(8, 2);
    await settleFinishedBosses(noonOf(11));
    expect(await balances()).toMatchObject({ U3: 3500 });
  });

  test("a boss that stood pays a smaller amount, once", async () => {
    await result("U1", 1, 100);
    expect(await settleFinishedBosses(noonOf(2))).toMatchObject([{ kills: 0, rewarded: 1 }]);
    expect(await settleFinishedBosses(noonOf(2))).toEqual([]);
    expect(await balances()).toEqual({ U1: 100 });
  });

  test("the final boss pays once for its three days and crowns both champions", async () => {
    await result("U1", 8, 500, 1);
    await result("U1", 9, 500, 1);
    await result("U2", 10, 100, 900);
    await defeat(8);
    await settleFinishedBosses(noonOf(10));
    expect(await balances()).toEqual({});
    await settleFinishedBosses(noonOf(11));
    expect(await balances()).toEqual({ U1: 3000, U2: 3000 });
    const titles = await mysql("user_titles as u")
      .join("titles as t", "t.id", "u.title_id")
      .orderBy("t.key")
      .select("u.user_id", "t.key");
    expect(titles).toEqual([
      { user_id: "U1", key: "worldboss_raid_damage" },
      { user_id: "U2", key: "worldboss_raid_puzzle" },
    ]);
  });

  test("the end of the event tells the achievements who made every strike of every day", async () => {
    const evaluate = jest.spyOn(AchievementEngineService, "evaluate");
    try {
      for (let day = 1; day <= 10; day += 1) {
        await result("every", day, 100);
        await result("short", day, 100);
        if (day !== 4) await result("absent", day, 100);
      }
      await mysql("raid_daily_result").update({ strikes: 3 });
      await mysql("raid_daily_result")
        .where({ user_id: "short", date: dateOf(10) })
        .update({ strikes: 2 });

      await settleFinishedBosses(noonOf(10));
      expect(evaluate).not.toHaveBeenCalled();
      await settleFinishedBosses(noonOf(11));
      await settleFinishedBosses(noonOf(11));
      expect(evaluate.mock.calls).toEqual([["every", "raid_event_settled", { fullAttendance: 1 }]]);
    } finally {
      evaluate.mockRestore();
    }
  });

  test("the final boss left standing still pays those who struck", async () => {
    await result("U1", 9, 100);
    await settleFinishedBosses(noonOf(11));
    expect(await balances()).toEqual({ U1: 1000 });
    expect(await getYesterdayReward("U1", noonOf(11))).toEqual({
      bossName: "大王",
      kills: 0,
      defeated: false,
      amount: 1000,
    });
  });

  test("two runs at once, or a run after a lost mark, pay once", async () => {
    await result("U1", 1, 100);
    await defeat(1);
    await Promise.all([settleFinishedBosses(noonOf(2)), settleFinishedBosses(noonOf(2))]);
    await mysql("raid_boss").update({ settled_at: null });
    await settleFinishedBosses(noonOf(2));
    expect(await balances()).toEqual({ U1: 300 });
  });

  test("a boss that cannot be settled does not hold up the next one", async () => {
    await result("", 1, 100); // the ledger refuses an empty player id
    await result("U2", 2, 100);
    await defeat(1);
    await defeat(2);
    await expect(settleFinishedBosses(noonOf(3))).rejects.toThrow();
    expect(await balances()).toEqual({ U2: 300 });
    expect(await mysql("raid_boss").whereNotNull("settled_at").pluck("position")).toEqual([2]);
  });
});

describe("around an event", () => {
  test("is announced three days ahead, without its puzzles", async () => {
    expect(await events.getUpcoming()).toBeNull();
    now = new Date("2026-12-29T04:00:00Z");
    expect(await events.getUpcoming()).toEqual({
      id: expect.any(Number) as number,
      name: "第一期",
      announcement: null,
      startDate: START,
      endDate: "2027-01-10",
      bossName: "大王",
      bossImage: null,
    });
  });

  test("says which day it is and who stands there", async () => {
    now = noonOf(7);
    expect(await events.getToday()).toMatchObject({ dayNo: 7, boss: { isFinal: false } });
    now = noonOf(8);
    expect(await events.getToday()).toMatchObject({ dayNo: 8, bossName: "大王" });
    now = noonOf(11);
    expect(await events.getToday()).toBeNull();
    expect(await events.getLatest()).toMatchObject({ name: "第一期" });
    expect(await events.listEvents()).toMatchObject([{ status: "ended", bossName: "大王" }]);
  });

  test("can be cancelled until the day it starts", async () => {
    const [event] = await events.listEvents();
    const id = event?.id ?? 0;
    now = noonOf(1);
    await expect(events.cancelEvent(id)).rejects.toMatchObject({ code: "EVENT_STARTED" });
    now = new Date("2026-12-31T15:59:59Z");
    await events.cancelEvent(id);
    expect(await mysql("raid_day")).toHaveLength(0);
    expect(await mysql("raid_boss")).toHaveLength(0);
    await expect(events.cancelEvent(id)).rejects.toMatchObject({ code: "EVENT_NOT_FOUND" });
  });
});

describe("an event opened today", () => {
  test("is live at once, ends on the day asked for, and pays its final boss by then", async () => {
    await mysql("raid_day").del();
    await mysql("raid_boss").del();
    await mysql("raid_event").del();
    now = noonOf(3);
    await events.createEvent({
      name: "馬上開",
      start_date: dateOf(3),
      end_date: dateOf(17),
      boss_id: bossId,
    });
    expect(await events.getToday()).toMatchObject({
      dayNo: 1,
      event: { endDate: "2027-01-17" },
      boss: { isFinal: false, position: 1 },
      bossImage: expect.stringMatching(/^\/art\/raid\/\w+-\w+\.webp$/) as string,
    });
    now = noonOf(15);
    expect(await events.getToday()).toMatchObject({ dayNo: 13, boss: { isFinal: true } });
    await result("U1", 17, 100);
    await defeat(13);
    await settleFinishedBosses(noonOf(17));
    expect(await balances()).toEqual({});
    await settleFinishedBosses(noonOf(18));
    expect(await balances()).toEqual({ U1: 3000 });
  });
});

describe("openNextEvent", () => {
  test.each([
    ["2027-01", "2027-01-01"],
    ["2027-02", "2027-02-05"],
    ["2027-05", "2027-05-07"],
  ])("the first Friday of %s is %s", (month, friday) => {
    expect(firstFridayOf(month)).toBe(friday);
  });

  test("opens a week ahead, once, with the boss that waited longest", async () => {
    const [other = 0] = await mysql("world_boss").insert({ name: "新王", hp_weight: 1 });
    const pool = [bossId, other];
    const RealDate = Date;
    jest.useFakeTimers({
      now: new RealDate("2027-01-29T04:00:00Z"),
      doNotFake: ["nextTick", "setImmediate", "setTimeout"],
    });
    try {
      expect(await openNextEvent(new RealDate("2027-01-28T04:00:00Z"), pool)).toBeNull();
      expect(await openNextEvent(new RealDate("2027-01-29T04:00:00Z"), [])).toBeNull();
      const id = await openNextEvent(new RealDate("2027-01-29T04:00:00Z"), pool);
      expect(id).not.toBeNull();
      expect(await openNextEvent(new RealDate("2027-01-30T04:00:00Z"), pool)).toBeNull();
      expect((await events.listEvents())[0]).toMatchObject({
        name: "2 月世界王",
        startDate: "2027-02-05",
        bossName: "新王",
      });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("openNextEvent beside an admin", () => {
  const friday = new Date("2027-01-29T04:00:00Z");
  beforeEach(() => {
    now = friday;
    jest.useFakeTimers({ now: friday, doNotFake: ["nextTick", "setImmediate", "setTimeout"] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test("does not bring back the event an admin cancelled", async () => {
    const id = (await openNextEvent(friday, [bossId])) ?? 0;
    await events.cancelEvent(id);
    expect(await events.listEvents()).toHaveLength(1);
    expect(await openNextEvent(friday, [bossId])).toBeNull();
    // by hand it can still be set up again
    await events.createEvent({ name: "重開", start_date: "2027-02-05", boss_id: bossId });
  });

  test("gives way to an event still running on those days", async () => {
    now = new Date("2027-01-20T04:00:00Z");
    await events.createEvent({ name: "一月底", start_date: "2027-01-29", boss_id: bossId });
    expect(await openNextEvent(friday, [bossId])).toBeNull();
  });
});

describe("runNightlyStrikes", () => {
  test("makes the strikes an entitled player has left, and nobody else's", async () => {
    jest.useFakeTimers({ now: noonOf(1), doNotFake: ["nextTick", "setImmediate", "setTimeout"] });
    try {
      now = noonOf(1);
      const today = await events.getToday();
      await strikes.strike({
        userId: "U1",
        date: START,
        unitIds: today?.trialUnitIds.slice(0, 3),
      });
      SubscriptionService.listUserIdsWithEffect.mockResolvedValue(["U1", "expired"]);
      SubscriptionService.hasEffect.mockImplementation(userId => Promise.resolve(userId === "U1"));
      await runNightlyStrikes();
      await runNightlyStrikes();
      expect(await mysql("raid_daily_result").select("user_id", "strikes")).toEqual([
        { user_id: "U1", strikes: 3 },
      ]);
      expect(await mysql("auto_world_boss_job_log").select("user_id", "hits")).toEqual([
        { user_id: "U1", hits: 2 },
      ]);
      const day = await strikes.getPlayerDay("U1");
      expect(day?.strikes.map(({ strikeNo }) => strikeNo)).toEqual([1, 2, 3]);
      expect(day?.roster).toHaveLength(9);
    } finally {
      jest.useRealTimers();
    }
  });
});
