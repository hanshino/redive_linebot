// U6 / KTD6：AchievementEngineService transaction core 與 per-user mutex 的真實 MySQL 證據。
// worldBossFixture 只會建立隨機 Princess_wbtest_ach_tx_* DB、跑 migration、最後 DROP 自己。
// Redis 使用 Jest 全域 mock；本檔不連既有 Redis，不 monkeypatch mysql.transaction。
import { execFileSync } from "node:child_process";
import { partial } from "../../../../__tests__/helpers/partial";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type {
  AchievementRow,
  AchievementWithCategory,
} from "../../../model/achievement/Achievement";
import { envText } from "../../../util/env";
import { redis as redisClient } from "../../../util/redis";
import * as AchievementEngineService from "../AchievementEngineService";
import type { EvaluationResult } from "../AchievementEngineService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

function assertIsolatedLocalMysql() {
  const host = envText("DB_HOST", "");
  if (!["localhost", "127.0.0.1"].includes(host)) {
    throw new Error(`refuse: DB_HOST is not local (${host})`);
  }
  const port = envText("DB_PORT", "3306");
  const names = execFileSync(
    "docker",
    ["ps", "--filter", `publish=${port}`, "--format", "{{.Names}}"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  ).trim();
  if (!names) throw new Error(`refuse: no local Docker MySQL publishes port ${port}`);
}
assertIsolatedLocalMysql();

const testDatabase = createWorldBossTestDatabase("ach_tx");
if (!testDatabase.databaseName.startsWith("Princess_wbtest_ach_tx_")) {
  throw new Error(`refuse: unsafe test database name (${testDatabase.databaseName})`);
}
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const redis = jest.mocked(redisClient);
const stones = stonesOf(mysql);

jest.setTimeout(90000);

const U = (ch: string) => "U" + ch.repeat(32);
let categoryId: number | undefined;
let incrementAchievement: AchievementRow;
let mentionAchievement: AchievementRow;

function definition(
  row: AchievementRow,
  overrides: Partial<AchievementRow> = {}
): AchievementWithCategory {
  return partial<AchievementWithCategory>({
    id: row.id,
    key: row.key,
    type: "milestone",
    target_value: 100,
    reward_stones: 0,
    condition: null,
    ...overrides,
  });
}

async function createSyntheticAchievement(
  key: string,
  overrides: Partial<AchievementRow> = {}
): Promise<AchievementRow> {
  const [id] = await mysql("achievements").insert({
    category_id: categoryId,
    key,
    name: key,
    description: "synthetic U6 fixture",
    icon: "test",
    type: "milestone",
    target_value: 1,
    reward_stones: 0,
    ...overrides,
  });
  return mysql("achievements").where({ id }).first();
}

function progress(userId: string, achievementId: number) {
  return mysql("user_achievement_progress")
    .where({ user_id: userId, achievement_id: achievementId })
    .first();
}

function rewards(userId: string) {
  return stones.entries(userId, { kind: "achievement_reward" });
}

interface QueryEvent {
  __knexQueryUid?: string;
  sql: string;
}

const inflight = new Map<string | undefined, string>();
let mutexSelectCount = 0;
mysql.on("query", (query: QueryEvent) => {
  if (query.__knexQueryUid === undefined) return;
  inflight.set(query.__knexQueryUid, query.sql);
  if (/achievement_user_lock.*for update/i.test(query.sql)) mutexSelectCount += 1;
});
mysql.on("query-response", (_result: unknown, query: QueryEvent) =>
  inflight.delete(query.__knexQueryUid)
);
mysql.on("query-error", (_error: unknown, query: QueryEvent) =>
  inflight.delete(query.__knexQueryUid)
);

function countInflight(pattern: RegExp) {
  return [...inflight.values()].filter(sql => pattern.test(sql)).length;
}

async function waitUntil(predicate: () => boolean, { timeout = 15000, interval = 20 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, interval));
  }
  return false;
}

async function provePathUsesMutex<T>(userId: string, action: () => Promise<T>): Promise<T> {
  await AchievementEngineService.ensureUserLock(userId);
  const holder = await mysql.transaction();
  let pending: Promise<T> | undefined;
  try {
    await holder("achievement_user_lock").where({ user_id: userId }).forUpdate().first();
    const selectsBefore = mutexSelectCount;
    pending = action();

    // Wrapper 的 trx 外 INSERT IGNORE 會先被同一 mutex row 擋住；不是 sleep 假定重疊。
    const blocked = await waitUntil(
      () => countInflight(/insert ignore into `achievement_user_lock`/i) === 1
    );
    expect(blocked).toBe(true);
    await holder.rollback();
    const result = await pending;
    expect(mutexSelectCount).toBeGreaterThan(selectsBefore);
    return result;
  } finally {
    if (!holder.isCompleted()) await holder.rollback().catch(() => undefined);
    if (pending) await pending.catch(() => undefined);
  }
}

describe("AchievementEngineService transactional core (isolated DB)", () => {
  beforeAll(async () => {
    const databaseName = await testDatabase.setup();
    expect(databaseName).toMatch(/^Princess_wbtest_ach_tx_/);
    expect(databaseName).not.toBe("Princess");

    [categoryId] = await mysql("achievement_categories").insert({
      key: "u6_synthetic",
      name: "U6 synthetic",
      icon: "test",
      order: 99,
    });
    incrementAchievement = await mysql("achievements").where({ key: "chat_100" }).first();
    mentionAchievement = await mysql("achievements")
      .where({ key: "mention_admin_hi_self" })
      .first();
    expect(incrementAchievement).toBeDefined();
    expect(mentionAchievement).toBeDefined();
  }, SETUP_TIMEOUT_MS);

  afterAll(() => testDatabase.teardown());

  beforeEach(() => {
    jest.clearAllMocks();
    redis.get.mockResolvedValue(null);
  });

  test("兩真實連線同 user 併發 evaluateStrict：mutex 序列化，increment 無 lost update", async () => {
    const userId = U("a");
    AchievementEngineService._setCache([definition(incrementAchievement, { target_value: 99 })]);
    await AchievementEngineService.ensureUserLock(userId);
    const holder = await mysql.transaction();
    let pending: Promise<[EvaluationResult, EvaluationResult]>;
    try {
      await holder("achievement_user_lock").where({ user_id: userId }).forUpdate().first();
      pending = Promise.all([
        AchievementEngineService.evaluateStrict(userId, "chat_message"),
        AchievementEngineService.evaluateStrict(userId, "chat_message"),
      ]);
      // 兩個 autocommit ensure 都已送到不同 pool connection，且同時等待 holder 的 mutex row。
      const overlapped = await waitUntil(
        () => countInflight(/insert ignore into `achievement_user_lock`/i) === 2
      );
      expect(overlapped).toBe(true);
      await holder.rollback();
    } finally {
      if (!holder.isCompleted()) await holder.rollback().catch(() => undefined);
    }

    const [first, second] = await pending;

    expect(first).toEqual({ unlocked: [] });
    expect(second).toEqual({ unlocked: [] });
    expect(await progress(userId, incrementAchievement.id)).toMatchObject({ current_value: 2 });
    expect(await mysql("achievement_user_lock").where({ user_id: userId })).toHaveLength(1);
  });

  test("strict reward 寫入失敗：progress / unlock / reward 同 trx 全 rollback；legacy 只在最外層吞錯", async () => {
    const strictUser = U("b");
    const legacyUser = U("c");
    const tooLargeForEntryInt = 2147483648;
    AchievementEngineService._setCache([
      definition(incrementAchievement, {
        target_value: 1,
        reward_stones: tooLargeForEntryInt,
      }),
    ]);
    await mysql("user_achievement_progress").insert([
      { user_id: strictUser, achievement_id: incrementAchievement.id, current_value: 0 },
      { user_id: legacyUser, achievement_id: incrementAchievement.id, current_value: 0 },
    ]);

    await expect(
      AchievementEngineService.evaluateStrict(strictUser, "chat_message")
    ).rejects.toBeDefined();
    expect(await progress(strictUser, incrementAchievement.id)).toMatchObject({ current_value: 0 });
    expect(
      await mysql("user_achievements").where({
        user_id: strictUser,
        achievement_id: incrementAchievement.id,
      })
    ).toHaveLength(0);
    expect(await rewards(strictUser)).toHaveLength(0);

    await expect(AchievementEngineService.evaluate(legacyUser, "chat_message")).resolves.toEqual({
      unlocked: [],
    });
    expect(await progress(legacyUser, incrementAchievement.id)).toMatchObject({ current_value: 0 });
    expect(
      await mysql("user_achievements").where({
        user_id: legacyUser,
        achievement_id: incrementAchievement.id,
      })
    ).toHaveLength(0);
    expect(await rewards(legacyUser)).toHaveLength(0);
  });

  test("被 mention 者沒有 user row：獨立 mutex 仍可建立並累加 progress", async () => {
    const mentioneeId = U("d");
    AchievementEngineService._setCache([
      definition(mentionAchievement, {
        target_value: 10,
        condition: { keywords: ["synthetic"] },
      }),
    ]);
    expect(await mysql("user").where({ platform_id: mentioneeId }).first()).toBeUndefined();

    await expect(
      AchievementEngineService.evaluateStrict(mentioneeId, "received_mention", {
        mentionedByUserId: U("e"),
        text: "synthetic",
      })
    ).resolves.toEqual({ unlocked: [] });

    expect(await progress(mentioneeId, mentionAchievement.id)).toMatchObject({ current_value: 1 });
    expect(
      await mysql("achievement_user_lock").where({ user_id: mentioneeId }).first()
    ).toBeDefined();
    expect(await mysql("user").where({ platform_id: mentioneeId }).first()).toBeUndefined();
  });

  test("legacy / strict / direct / batch 四路徑皆被同一 achievement_user_lock 互斥", async () => {
    const legacyUser = U("f");
    const strictUser = U("g");
    const directUser = U("h");
    const batchUser = U("i");
    const directAchievement = await createSyntheticAchievement("u6_direct_fixture");

    AchievementEngineService._setCache([]);
    await expect(
      provePathUsesMutex(legacyUser, () =>
        AchievementEngineService.evaluate(legacyUser, "unknown_event")
      )
    ).resolves.toEqual({ unlocked: [] });

    AchievementEngineService._setCache([]);
    await expect(
      provePathUsesMutex(strictUser, () =>
        AchievementEngineService.evaluateStrict(strictUser, "unknown_event")
      )
    ).resolves.toEqual({ unlocked: [] });

    AchievementEngineService._setCache([definition(directAchievement, { target_value: 1 })]);
    await expect(
      provePathUsesMutex(directUser, () =>
        AchievementEngineService.unlockByKey(directUser, directAchievement.key)
      )
    ).resolves.toMatchObject({ unlocked: true });

    await mysql("chat_user_data").insert({ user_id: batchUser, current_exp: 1 });
    AchievementEngineService._setCache([definition(incrementAchievement, { target_value: 99 })]);
    await expect(
      provePathUsesMutex(batchUser, () => AchievementEngineService.batchEvaluate())
    ).resolves.toBeUndefined();
    expect(await progress(batchUser, incrementAchievement.id)).toMatchObject({ current_value: 1 });
    await mysql("chat_user_data").where({ user_id: batchUser }).delete();
  });

  test("direct unlockByKey：unlock 與 reward 同 trx commit，重複呼叫不二付", async () => {
    const userId = U("j");
    const achievement = await createSyntheticAchievement("u6_direct_reward_fixture");
    AchievementEngineService._setCache([
      definition(achievement, { target_value: 1, reward_stones: 7 }),
    ]);

    await expect(
      AchievementEngineService.unlockByKey(userId, achievement.key)
    ).resolves.toMatchObject({
      unlocked: true,
    });
    await expect(AchievementEngineService.unlockByKey(userId, achievement.key)).resolves.toEqual({
      unlocked: false,
      reason: "already_unlocked",
    });
    expect(
      await mysql("user_achievements").where({ user_id: userId, achievement_id: achievement.id })
    ).toHaveLength(1);
    expect(await rewards(userId)).toHaveLength(1);
  });

  test("batchEvaluate reward 失敗：該 user 的 progress / unlock / reward 全 rollback", async () => {
    const userId = U("k");
    await mysql("chat_user_data").insert({ user_id: userId, current_exp: 1 });
    AchievementEngineService._setCache([
      definition(incrementAchievement, { target_value: 1, reward_stones: 2147483648 }),
    ]);

    await expect(AchievementEngineService.batchEvaluate()).rejects.toBeDefined();
    expect(await progress(userId, incrementAchievement.id)).toBeUndefined();
    expect(
      await mysql("user_achievements").where({
        user_id: userId,
        achievement_id: incrementAchievement.id,
      })
    ).toHaveLength(0);
    expect(await rewards(userId)).toHaveLength(0);
  });

  test("batch broad scan 較舊時不覆寫 mutex 內已較新的 progress", async () => {
    const userId = U("n");
    await mysql("chat_user_data").insert({ user_id: userId, current_exp: 1 });
    await mysql("user_achievement_progress").insert({
      user_id: userId,
      achievement_id: incrementAchievement.id,
      current_value: 5,
    });
    AchievementEngineService._setCache([definition(incrementAchievement, { target_value: 99 })]);

    await AchievementEngineService.batchEvaluate();

    expect(await progress(userId, incrementAchievement.id)).toMatchObject({ current_value: 5 });
    await mysql("chat_user_data").where({ user_id: userId }).delete();
  });

  test("外部 transaction 可直接呼叫 evaluateInTransaction（U4 contract）", async () => {
    const userId = U("l");
    AchievementEngineService._setCache([definition(incrementAchievement, { target_value: 99 })]);
    await AchievementEngineService.ensureUserLock(userId);

    await expect(
      mysql.transaction(trx =>
        AchievementEngineService.evaluateInTransaction(trx, userId, "chat_message", {})
      )
    ).resolves.toEqual({ unlocked: [] });
    expect(await progress(userId, incrementAchievement.id)).toMatchObject({ current_value: 1 });
  });

  test("外部 caller 在 core 成功後 rollback：progress / unlock / reward 仍不落地", async () => {
    const userId = U("m");
    AchievementEngineService._setCache([
      definition(incrementAchievement, { target_value: 1, reward_stones: 7 }),
    ]);
    await AchievementEngineService.ensureUserLock(userId);

    await expect(
      mysql.transaction(async trx => {
        const result = await AchievementEngineService.evaluateInTransaction(
          trx,
          userId,
          "chat_message",
          {}
        );
        expect(result.unlocked).toHaveLength(1);
        throw new Error("synthetic caller rollback");
      })
    ).rejects.toThrow("synthetic caller rollback");

    expect(await progress(userId, incrementAchievement.id)).toBeUndefined();
    expect(
      await mysql("user_achievements").where({
        user_id: userId,
        achievement_id: incrementAchievement.id,
      })
    ).toHaveLength(0);
    expect(await rewards(userId)).toHaveLength(0);
  });
});
