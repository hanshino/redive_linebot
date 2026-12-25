// 訂閱權益查詢在真實 MySQL 下的行為：單人（listActive / hasEffect）、批次（listUserIdsWithEffect），
// 以及建立在它們之上的三支 cron 名單與每日配給。
// DB 只使用隨機 Princess_wbtest_sub_entitle_*。
import moment from "moment";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import * as AutoGacha from "../../../../bin/AutoGacha";
import * as AutoWorldBossAttack from "../../../../bin/AutoWorldBossAttack";
import * as subscribeCardSeeder from "../../../../seeds/SubscribeCardSeeder";
import * as SubscribeUser from "../../../model/subscription/SubscribeUser";
import * as GachaService from "../../gacha/GachaService";
import * as SubscriptionService from "../SubscriptionService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("sub_entitle");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_sub_entitle_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

jest.setTimeout(90000);

const U = (ch: string) => "U" + ch.repeat(32);
const DAY = 86400000;
// MySQL TIMESTAMP has no fractional seconds; keep "now" on a whole second.
const NOW = new Date(Math.floor(Date.now() / 1000) * 1000);
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

async function subscribe(userId: string, key: string, { start = -DAY, end = DAY } = {}) {
  await mysql("subscribe_user").insert({
    user_id: userId,
    subscribe_card_key: key,
    start_at: at(start),
    end_at: at(end),
  });
}

beforeAll(async () => {
  await testDatabase.setup();
  await subscribeCardSeeder.seed(mysql);
  // A card whose switch is stored but off, and two effects only the plain month card carries:
  // one to tell "superseded" apart from "absent", and auto_daily_gacha as production has it
  // on every card (a month + month_plus holder then has it twice).
  await mysql("subscribe_card").insert([
    {
      key: "off_switch",
      name: "關閉的開關",
      price: 1,
      duration: 30,
      effects: JSON.stringify([{ type: "auto_world_boss", value: 0 }]),
    },
  ]);
  await mysql("subscribe_card")
    .where({ key: "month" })
    .update({
      effects: JSON.stringify([
        { type: "gacha_times", value: 1 },
        { type: "daily_ration", value: 200 },
        { type: "month_only", value: 1 },
        { type: "auto_daily_gacha", value: 1 },
      ]),
    });
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  await testDatabase.teardown();
});

beforeEach(async () => {
  await mysql("subscribe_user").del();
  await mysql("user_auto_preference").del();
  await mysql("gacha_record").del();
  await mysql("subscribe_job_log").del();
});

describe("listActive", () => {
  test("returns one row per card in effect, with the card's effects parsed", async () => {
    await subscribe(U("a"), "season");
    await subscribe(U("b"), "month_plus");

    const active = await SubscriptionService.listActive(U("a"), NOW);

    expect(active).toHaveLength(1);
    expect(active[0]).toEqual(
      expect.objectContaining({
        key: "season",
        subscribe_card_key: "season",
        paused: false,
        supersededByEndAt: null,
        effects: [
          { type: "gacha_times", value: 2 },
          { type: "daily_ration", value: 500 },
        ],
      })
    );
    expect(new Date(active[0]?.end_at ?? NaN).getTime()).toBe(at(DAY).getTime());
  });

  test("a card is in effect from start_at up to, not including, end_at", async () => {
    await subscribe(U("a"), "month", { start: 0, end: DAY });
    await subscribe(U("b"), "month", { start: -DAY, end: 0 });
    await subscribe(U("c"), "month", { start: 1000, end: DAY });

    expect(await SubscriptionService.listActive(U("a"), NOW)).toHaveLength(1);
    expect(await SubscriptionService.listActive(U("b"), NOW)).toEqual([]);
    expect(await SubscriptionService.listActive(U("c"), NOW)).toEqual([]);
    expect(await SubscriptionService.listActive(U("c"), at(1000))).toHaveLength(1);
  });

  test("marks month as paused while month_plus is held, and season never", async () => {
    await subscribe(U("a"), "month", { end: 20 * DAY });
    await subscribe(U("a"), "month_plus", { end: 10 * DAY });
    await subscribe(U("a"), "season");

    const byKey = Object.fromEntries(
      (await SubscriptionService.listActive(U("a"), NOW)).map(sub => [sub.key, sub])
    );

    expect(byKey["month"]?.paused).toBe(true);
    expect(new Date(byKey["month"]?.supersededByEndAt ?? NaN).getTime()).toBe(
      at(10 * DAY).getTime()
    );
    expect(byKey["month_plus"]?.paused).toBe(false);
    expect(byKey["season"]?.paused).toBe(false);
  });

  test("answers an empty list for an unknown player or no player", async () => {
    expect(await SubscriptionService.listActive(U("z"), NOW)).toEqual([]);
    expect(await SubscriptionService.listActive("", NOW)).toEqual([]);
  });

  test("the daily gacha quota counts only cards that are not paused", async () => {
    await subscribe(U("a"), "month");
    await subscribe(U("a"), "month_plus");
    await subscribe(U("a"), "season");

    const active = await GachaService.getActiveGachaSubscriptions(U("a"), NOW);

    // month_plus 2 + season 2; the paused month's 1 is not counted.
    expect(GachaService.sumGachaTimesBonus(active)).toBe(4);
  });
});

describe("hasEffect", () => {
  test("is true for an effect on any card in effect", async () => {
    await subscribe(U("a"), "month_plus");

    expect(await SubscriptionService.hasEffect(U("a"), "auto_daily_gacha")).toBe(true);
    expect(await SubscriptionService.hasEffect(U("a"), "auto_world_boss")).toBe(true);
    expect(await SubscriptionService.hasEffect(U("a"), "no_such_effect")).toBe(false);
  });

  test("is false when the card lacks the effect, expired, or has not started", async () => {
    await subscribe(U("a"), "season");
    await subscribe(U("b"), "month_plus", { start: -2 * DAY, end: -1000 });
    await subscribe(U("c"), "month_plus", { start: DAY / 2, end: DAY });

    for (const user of [U("a"), U("b"), U("c"), U("z")]) {
      expect(await SubscriptionService.hasEffect(user, "auto_daily_gacha")).toBe(false);
    }
  });

  test("looks at every card the player holds", async () => {
    await subscribe(U("a"), "season");
    await subscribe(U("a"), "month_plus");

    expect(await SubscriptionService.hasEffect(U("a"), "auto_janken_fate")).toBe(true);
  });

  // 維持現狀：覆蓋規則只影響 daily_ration / gacha_times 的發放與計數，不影響 hasEffect。
  test("still counts an effect that sits on a superseded card", async () => {
    await subscribe(U("a"), "month");
    await subscribe(U("a"), "month_plus");

    const month = (await SubscriptionService.listActive(U("a"), NOW)).find(s => s.key === "month");
    expect(month?.paused).toBe(true);
    expect(await SubscriptionService.hasEffect(U("a"), "month_only")).toBe(true);
  });

  test("is false for an effect stored with a falsy value", async () => {
    await subscribe(U("a"), "off_switch");

    expect(await SubscriptionService.hasEffect(U("a"), "auto_world_boss")).toBe(false);
  });

  test("is false without a player or an effect type", async () => {
    expect(await SubscriptionService.hasEffect("", "auto_daily_gacha")).toBe(false);
    expect(await SubscriptionService.hasEffect(U("a"), "")).toBe(false);
  });
});

describe("listUserIdsWithEffect", () => {
  async function population() {
    await subscribe(U("a"), "month_plus");
    await subscribe(U("b"), "season");
    await subscribe(U("c"), "month_plus", { start: -2 * DAY, end: 0 });
    await subscribe(U("d"), "month_plus", { start: DAY / 2, end: DAY });
    await subscribe(U("e"), "month");
    await subscribe(U("e"), "month_plus");
    await subscribe(U("f"), "off_switch");
    return [U("a"), U("b"), U("c"), U("d"), U("e"), U("f")];
  }

  test("lists each player in effect once, in user id order", async () => {
    await population();

    expect(await SubscriptionService.listUserIdsWithEffect("auto_world_boss", NOW)).toEqual([
      U("a"),
      U("e"),
    ]);
    expect(await SubscriptionService.listUserIdsWithEffect("daily_ration", NOW)).toEqual([
      U("a"),
      U("b"),
      U("e"),
    ]);
  });

  test.each(["auto_daily_gacha", "auto_world_boss", "gacha_times", "month_only", "nothing"])(
    "agrees with hasEffect for every player (%s)",
    async effectType => {
      const users = await population();

      const single: string[] = [];
      for (const user of users) {
        if (await SubscriptionService.hasEffect(user, effectType)) single.push(user);
      }

      expect(await SubscriptionService.listUserIdsWithEffect(effectType)).toEqual(single);
    }
  );

  test("answers an empty list when no card carries the effect, or none is asked for", async () => {
    await population();

    expect(await SubscriptionService.listUserIdsWithEffect("nothing", NOW)).toEqual([]);
    expect(await SubscriptionService.listUserIdsWithEffect("", NOW)).toEqual([]);
  });
});

describe("cron target lists", () => {
  test("auto gacha: entitled, switched on, and not drawn today — one row per player", async () => {
    await subscribe(U("a"), "month_plus");
    await subscribe(U("b"), "month_plus");
    await subscribe(U("c"), "month_plus");
    await subscribe(U("d"), "season");
    await subscribe(U("e"), "month_plus", { start: -2 * DAY, end: -1000 });
    await mysql("user_auto_preference").insert([
      { user_id: U("a"), auto_daily_gacha: 1, auto_daily_gacha_mode: "pickup" },
      { user_id: U("b"), auto_daily_gacha: 0 },
      { user_id: U("c"), auto_daily_gacha: 1 },
      { user_id: U("d"), auto_daily_gacha: 1 },
      { user_id: U("e"), auto_daily_gacha: 1 },
    ]);
    await mysql("gacha_record").insert({ user_id: U("c"), created_at: new Date() });

    const targets = await AutoGacha.loadTargets();

    expect(targets.map(t => ({ ...t }))).toEqual([
      { user_id: U("a"), auto_daily_gacha_mode: "pickup" },
    ]);
  });

  test("auto gacha: a player holding two cards with the effect is listed once", async () => {
    await subscribe(U("a"), "month");
    await subscribe(U("a"), "month_plus");
    await mysql("user_auto_preference").insert({ user_id: U("a"), auto_daily_gacha: 1 });

    expect((await AutoGacha.loadTargets()).map(t => t.user_id)).toEqual([U("a")]);
  });

  test("auto gacha: a draw from yesterday does not count as today's", async () => {
    await subscribe(U("a"), "month_plus");
    await mysql("user_auto_preference").insert({ user_id: U("a"), auto_daily_gacha: 1 });
    await mysql("gacha_record").insert({
      user_id: U("a"),
      created_at: moment().subtract(1, "day").startOf("day").toDate(),
    });

    expect((await AutoGacha.loadTargets()).map(t => t.user_id)).toEqual([U("a")]);
  });

  test("auto world boss: entitled players, on by default, off only when switched off", async () => {
    await subscribe(U("a"), "month_plus");
    await subscribe(U("b"), "month_plus");
    await subscribe(U("c"), "month_plus");
    await subscribe(U("d"), "season");
    await mysql("user_auto_preference").insert([
      { user_id: U("b"), auto_world_boss: 0 },
      { user_id: U("c"), auto_world_boss: 1, auto_world_boss_mode: "skill" },
      { user_id: U("d"), auto_world_boss: 1 },
    ]);

    expect(await AutoWorldBossAttack.loadTargets()).toEqual([
      { user_id: U("a"), auto_world_boss_mode: null },
      { user_id: U("c"), auto_world_boss_mode: "skill" },
    ]);
  });

  test("daily ration: holders in effect, minus those superseded or already paid today", async () => {
    await subscribe(U("a"), "month");
    await subscribe(U("b"), "month");
    await subscribe(U("b"), "month_plus");
    await subscribe(U("c"), "month");
    await subscribe(U("d"), "month", { start: -2 * DAY, end: -1000 });
    await mysql("subscribe_job_log").insert({
      user_id: U("c"),
      type: "month_daily_ration",
      created_at: new Date(),
    });

    const month = await SubscribeUser.getDailyRation({ key: "month", now: moment() });
    const plus = await SubscribeUser.getDailyRation({ key: "month_plus", now: moment() });

    expect(month.map(row => row.user_id)).toEqual([U("a")]);
    expect(plus.map(row => row.user_id)).toEqual([U("b")]);
  });
});
