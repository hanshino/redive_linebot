import type { RecapSource } from "../../src/model/application/YearRecapSource";
import { assemble, summarizeChat, maxWinStreak, percentiles } from "../../bin/YearRecapBuild";

const day = (d: string, msg_count: number, user_id = "A") => ({ user_id, d, msg_count });
const emptyRaw = (): RecapSource => ({
  chatDays: [],
  lateNights: [],
  keywords: [],
  gacha: [],
  favorites: [],
  pool: [],
  jankenResults: [],
  jankenChoices: [],
  jankenOpponents: [],
  signin: [],
  achievementUnlocks: [],
  achievementOwners: [],
  achievements: [],
  prestige: [],
  race: [],
});

describe("YearRecapBuild", () => {
  test("summarizeChat finds the longest run of consecutive days across a month boundary", () => {
    const summary = summarizeChat([
      day("2026-05-02", 10),
      day("2026-05-30", 5),
      day("2026-05-31", 40),
      day("2026-06-01", 7),
      day("2026-06-03", 40),
    ]);
    expect(summary).toEqual({
      messages: 102,
      activeDays: 5,
      longestStreak: 3,
      peakDate: "2026-05-31",
      peakMessages: 40,
    });
  });

  test("maxWinStreak: a loss breaks the streak, a draw does not", () => {
    expect(maxWinStreak([1, 1, 0, 1, 2, 1, 1])).toBe(3);
    expect(maxWinStreak([2, 0])).toBe(0);
  });

  test("percentiles is the share scoring strictly lower, so ties share a rank", () => {
    const result = percentiles(
      new Map([
        ["a", 1],
        ["b", 5],
        ["c", 5],
        ["d", 9],
      ])
    );
    expect(Object.fromEntries(result)).toEqual({ a: 0, b: 25, c: 25, d: 75 });
  });

  test("assemble builds sections, ranks them, and picks the strongest as the highlight", () => {
    const raw = emptyRaw();
    // A: light chatter, heavy and lucky gacha player. B: heavy chatter only.
    for (let i = 1; i <= 7; i++) raw.chatDays.push(day(`2026-06-0${String(i)}`, 1, "A"));
    for (let i = 1; i <= 8; i++) raw.chatDays.push(day(`2026-06-0${String(i)}`, 50, "B"));
    raw.lateNights = [
      { user_id: "A", c: "3" },
      { user_id: "nobody", c: "9" },
    ];
    raw.keywords = [{ user_id: "A", keyword: "布丁", c: "12" }];
    raw.gacha = [
      { user_id: "A", pulls: "200", rainbow: "10" },
      { user_id: "C", pulls: "100", rainbow: "1" },
      { user_id: "D", pulls: "10", rainbow: "9" },
    ];
    raw.pool = [{ ID: 7, Name: "可可蘿", HeadImage_Url: "img" }];
    raw.favorites = [{ user_id: "A", character_id: 7, c: 3 }];
    raw.jankenResults = [
      { user_id: "A", result: 1 },
      { user_id: "A", result: 1 },
      { user_id: "A", result: 2 },
    ];
    raw.jankenChoices = [
      { user_id: "A", choice: "rock", c: 1 },
      { user_id: "A", choice: "paper", c: 2 },
    ];
    raw.jankenOpponents = [
      { user_id: "A", c: 1, display_name: "路人" },
      { user_id: "A", c: 2, display_name: "宿敵" },
    ];
    raw.achievementUnlocks = [
      { user_id: "A", achievement_id: 1 },
      { user_id: "A", achievement_id: 2 },
    ];
    raw.achievementOwners = [
      { achievement_id: 1, c: 900 },
      { achievement_id: 2, c: 3 },
    ];
    raw.achievements = [
      { id: 1, name: "常見", icon: "a" },
      { id: 2, name: "稀有", icon: "b" },
    ];

    const recaps = assemble(raw);
    const a = recaps.get("A");

    expect(a?.chat).toMatchObject({
      messages: 7,
      activeDays: 7,
      longestStreak: 7,
      percentile: 0,
      lateNights: 3,
    });
    expect(recaps.has("nobody")).toBe(false);
    expect(a?.keywords).toEqual([{ keyword: "布丁", count: 12 }]);
    expect(a?.gacha).toMatchObject({
      pulls: 200,
      rainbow: 10,
      percentile: 66,
      luckPercentile: 50,
      favorite: { name: "可可蘿", image: "img", count: 3 },
    });
    expect(a?.janken).toEqual({
      matches: 3,
      wins: 2,
      loses: 1,
      draws: 0,
      maxStreak: 2,
      favoriteChoice: "paper",
      nemesis: { name: "宿敵", matches: 2 },
      percentile: 0,
    });
    expect(a?.achievements).toEqual({
      unlocked: 2,
      rarest: { name: "稀有", icon: "b", owners: 3 },
      percentile: 0,
    });
    expect(a?.highlight).toEqual({ key: "gacha", percentile: 66 });
    expect(recaps.get("B")?.highlight).toEqual({ key: "chat", percentile: 50 });
    // D pulled too few times for luck to mean anything.
    const lucky = recaps.get("D")?.gacha;
    if (!lucky) throw new Error("D has no gacha section");
    expect(lucky.luckPercentile).toBeUndefined();
  });

  test("assemble drops users with under a week of chat and no game activity", () => {
    const raw = emptyRaw();
    raw.chatDays = [day("2026-06-01", 99, "lurker")];
    raw.signin = [{ user_id: "lurker", days: 3, makeup: 0 }];
    expect(assemble(raw).size).toBe(0);
  });

  test("assemble ranks only among users who get a recap", () => {
    const raw = emptyRaw();
    raw.gacha = [
      { user_id: "G1", pulls: 10, rainbow: 1 },
      { user_id: "G2", pulls: 20, rainbow: 1 },
    ];
    const unlock = (user_id: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ user_id, achievement_id: i + 1 }));
    raw.achievementUnlocks = [
      ...unlock("G1", 2),
      ...unlock("G2", 3),
      // Dropped users with a single unlock must not lift everyone else's percentile.
      ...["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"].flatMap(id => unlock(id, 1)),
    ];
    const recaps = assemble(raw);
    expect(recaps.size).toBe(2);
    expect(recaps.get("G1")?.achievements?.percentile).toBe(0);
    expect(recaps.get("G2")?.achievements?.percentile).toBe(50);
  });
});
