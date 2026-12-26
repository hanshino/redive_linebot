import { partial, stub, type DeepPartial } from "../../../../__tests__/helpers/partial";
import * as UserModelModule from "../../../model/user/User";
import type { UserProfile } from "../../../model/user/User";
import * as broadcastQueueModule from "../../../util/broadcastQueue";
import { DefaultLogger } from "../../../util/logger";
import { redis as redisClient } from "../../../util/redis";
import * as AchievementEngineServiceModule from "../../achievement/AchievementEngineService";
import * as EquipmentServiceModule from "../../inventory/EquipmentService";
import type { EquipmentBonuses } from "../../inventory/EquipmentService";
import * as MinigameServiceModule from "../../job/MinigameService";
import * as RPGCharacterModule from "../../job/RPGCharacterService";
import * as AttackService from "../WorldBossAttackService";
import * as BattleServiceModule from "../WorldBossBattleService";
import type { AttackResult } from "../WorldBossBattleService";
import * as SeasonServiceModule from "../WorldBossSeasonService";
import type { SettledReward } from "../../../model/worldboss/WorldBossSeasonReward";

jest.mock("../WorldBossBattleService", () => ({
  attack: jest.fn(),
}));
jest.mock("../WorldBossSeasonService", () => ({ getLatestSettledResult: jest.fn() }));
jest.mock("../../job/MinigameService", () => ({
  findByUserId: jest.fn(),
  createByUserId: jest.fn(),
}));
jest.mock("../../inventory/EquipmentService", () => ({ getEquipmentBonuses: jest.fn() }));
jest.mock("../../achievement/AchievementEngineService", () => ({ evaluate: jest.fn() }));
jest.mock("../../job/RPGCharacterService", () => ({ make: jest.fn() }));
jest.mock("../../../model/user/User", () => ({ getProfile: jest.fn() }));
jest.mock("../../../util/broadcastQueue", () => ({ pushEvent: jest.fn() }));
jest.mock("../../../util/redis", () => ({
  redis: { set: jest.fn(), get: jest.fn(), eval: jest.fn() },
}));

const mockLineClient = {
  pushMessage: jest.fn(),
  multicast: jest.fn(),
  broadcast: jest.fn(),
  replyMessage: jest.fn(),
  reply: jest.fn(),
};
jest.mock("../../../lib/bot", () => ({ getClient: jest.fn(() => mockLineClient) }));

const BattleService = jest.mocked(BattleServiceModule);
const SeasonService = jest.mocked(SeasonServiceModule);
const MinigameService = jest.mocked(MinigameServiceModule);
const EquipmentService = jest.mocked(EquipmentServiceModule);
const AchievementEngineService = jest.mocked(AchievementEngineServiceModule);
const RPGCharacter = jest.mocked(RPGCharacterModule);
const UserModel = jest.mocked(UserModelModule);
const broadcastQueue = jest.mocked(broadcastQueueModule);
const redis = jest.mocked(redisClient);
const ActualRPGCharacter = jest.requireActual<typeof RPGCharacterModule>(
  "../../job/RPGCharacterService"
);

type ProgressWithJob = NonNullable<Awaited<ReturnType<typeof MinigameServiceModule.findByUserId>>>;
type Character = ReturnType<typeof RPGCharacterModule.make>;

const USER = "Uattacker";
const GROUP = `C${"a".repeat(32)}`;
const OTHER_GROUP = `C${"b".repeat(32)}`;
const ROOM = `R${"c".repeat(32)}`;

function character({ standard = 100, skill = 200, skillCost = 7 } = {}): Character {
  return partial<Character>({
    getStandardDamage: jest.fn(() => standard),
    getSkillOneDamage: jest.fn(() => skill),
    skillOne: { cost: skillCost },
  });
}

/** A character whose costs are read and who never attacks. */
function characterWithSkill(skillOne: {
  cost: number;
  name: string;
  description?: string;
}): Character {
  return partial<Character>({ skillOne });
}

/** The arguments of one of a mock's calls. */
function callArgs<Args extends unknown[]>(fn: { mock: { calls: Args[] } }, index = 0): Args {
  const args = fn.mock.calls[index];
  if (!args) throw new Error(`the mock has no call ${String(index)}`);
  return args;
}

function result(overrides: DeepPartial<AttackResult> = {}): AttackResult {
  return partial<AttackResult>({
    rawDamage: "100",
    effectDamage: "0",
    effectiveDamage: "100",
    overkillDamage: "0",
    scoreGained: { direct: "100", assist: "0", relay: "0" },
    consumedEffect: null,
    createdEffect: null,
    cost: 10,
    cleared: false,
    cycleAdvanced: false,
    attackedCycleNo: 3,
    cycleNo: 3,
    boss: { id: 7, position: 2, name: "冰狼" },
    levelResult: { levelUp: false },
    seasonTotalDamage: "1000",
    seasonTotalScore: "1000",
    daily: { limit: 100, used: 10, remaining: 90 },
    ...overrides,
  });
}

function error(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function expectReplyOnlyDelivery(): void {
  expect(mockLineClient.pushMessage).not.toHaveBeenCalled();
  expect(mockLineClient.multicast).not.toHaveBeenCalled();
  expect(mockLineClient.broadcast).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
  redis.set.mockResolvedValue("OK");
  redis.get.mockResolvedValue(GROUP);
  redis.eval.mockResolvedValue(1);
  MinigameService.findByUserId.mockResolvedValue(
    partial<ProgressWithJob>({ level: 4, job_key: "swordman" })
  );
  EquipmentService.getEquipmentBonuses.mockResolvedValue(
    partial<EquipmentBonuses>({
      atk_percent: 0,
      cost_reduction: 0,
      exp_bonus: 0,
    })
  );
  RPGCharacter.make.mockReturnValue(character());
  BattleService.attack.mockResolvedValue(result());
  SeasonService.getLatestSettledResult.mockResolvedValue(undefined);
  AchievementEngineService.evaluate.mockResolvedValue({ unlocked: [] });
  UserModel.getProfile.mockResolvedValue(null);
  broadcastQueue.pushEvent.mockResolvedValue(true);
});

describe("WorldBossAttackService — input validation", () => {
  it.each([undefined, null, "", 0, "0", "-1", "1.5", "abc", " 1", {}])(
    "rejects roundId %p before any side effect",
    async roundId => {
      await expect(
        AttackService.attack({ userId: USER, roundId, attackType: "standard" })
      ).rejects.toMatchObject({ code: "INVALID_ROUND_ID" });
      expect(redis.set).not.toHaveBeenCalled();
      expect(BattleService.attack).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, null, "", "ultimate", "STANDARD", 1])(
    "rejects attackType %p before any side effect",
    async attackType => {
      await expect(
        AttackService.attack({ userId: USER, roundId: 2, attackType })
      ).rejects.toMatchObject({ code: "INVALID_ATTACK_TYPE" });
      expect(redis.set).not.toHaveBeenCalled();
      expect(BattleService.attack).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, null, "", 123])("rejects userId %p", async userId => {
    await expect(
      AttackService.attack({ userId, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "INVALID_USER" });
    expect(BattleService.attack).not.toHaveBeenCalled();
  });

  // Legacy-card compatibility: old group Flex cards already delivered to LINE chat
  // history still postback attackType "standard". The button that produced it is gone
  // from the template, but this value must keep working forever, or every old card in
  // every group's history silently stops responding when tapped.
  it("still accepts the retired 'standard' attackType (old Flex cards in chat history)", async () => {
    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });
    expect(BattleService.attack).toHaveBeenCalledWith(
      expect.objectContaining({ attackType: "standard" })
    );
  });
});

describe("WorldBossAttackService — the shared attack seam", () => {
  describe.each([
    ["adventurer", 8, 1.2],
    ["swordman", 10, 1.8],
    ["mage", 7, 0.7],
    ["thief", 20, 2.1],
  ])("RPG skill contract — %s", (jobKey, expectedCost, expectedRate) => {
    it("uses the adjusted cost and rate", () => {
      const instance = ActualRPGCharacter.make(jobKey, { level: 100 });
      expect(instance.skillOne).toEqual(
        expect.objectContaining({
          cost: expectedCost,
          rate: expectedRate,
        })
      );
    });

    it("uses normal damage and does not add an unintended critical hit", () => {
      const instance = ActualRPGCharacter.make(jobKey, { level: 100 });
      jest.spyOn(instance, "getNormalDamage").mockReturnValue(1000);
      const critical = jest.spyOn(instance, "isCritical").mockReturnValue(false);

      expect(instance.getSkillOneDamage()).toBe(Math.floor(1000 * expectedRate));
      if (jobKey === "swordman" || jobKey === "adventurer") {
        expect(critical).not.toHaveBeenCalled();
      }
    });
  });

  it("keeps mage and thief critical settings unchanged", () => {
    expect(ActualRPGCharacter.make("mage", { level: 100 }).skillOne).toEqual(
      expect.objectContaining({
        criticalRate: 25,
        criticalConfig: [
          { min: 1.8, max: 2.2, rate: 60 },
          { min: 2.2, max: 2.6, rate: 25 },
          { min: 2.6, max: 3.0, rate: 12 },
          { min: 3.0, max: 3.5, rate: 3 },
        ],
      })
    );
    expect(ActualRPGCharacter.make("thief", { level: 100 }).skillOne).toEqual(
      expect.objectContaining({
        criticalRate: 50,
        criticalConfig: [
          { min: 1.2, max: 1.5, rate: 10 },
          { min: 1.5, max: 2.0, rate: 25 },
          { min: 2.0, max: 2.8, rate: 35 },
          { min: 2.8, max: 3.8, rate: 25 },
          { min: 3.8, max: 5.0, rate: 5 },
        ],
      })
    );
    expect(ActualRPGCharacter.make("swordman", { level: 100 }).skillOne).not.toHaveProperty(
      "criticalRate"
    );
  });

  it("keeps standard attacks independent from skill values", () => {
    const instance = ActualRPGCharacter.make("mage", { level: 100 });
    expect(instance.getStandardDamage()).toBe(11000);
    expect(instance.attack()).toBe(11000);
  });

  it("computes standard damage, base cost and exp from RPG + equipment exactly", async () => {
    const standard = character({ standard: 100, skill: 999, skillCost: 7 });
    RPGCharacter.make.mockReturnValue(standard);
    MinigameService.findByUserId.mockResolvedValue(
      partial<ProgressWithJob>({ level: 8, job_key: "mage" })
    );
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({
        atk_percent: 0.25,
        cost_reduction: 2,
        exp_bonus: 5,
      })
    );

    await AttackService.attack({ userId: USER, roundId: "2", attackType: "standard" });

    expect(RPGCharacter.make).toHaveBeenCalledWith("mage", { level: 8 });
    expect(standard.getStandardDamage).toHaveBeenCalledTimes(1);
    expect(standard.getSkillOneDamage).not.toHaveBeenCalled();
    expect(BattleService.attack).toHaveBeenCalledWith({
      userId: USER,
      attackType: "standard",
      roundId: "2",
      rawDamage: 125,
      jobKey: "mage",
      cost: 8,
      exp: 125,
    });
    // The transitional `damage` alias is gone: BattleService takes rawDamage + jobKey only.
    // toHaveBeenCalledWith is exact, so an extra key would already fail — this asserts the
    // intent explicitly so a future re-add is caught by name.
    expect(callArgs(BattleService.attack)[0]).not.toHaveProperty("damage");
  });

  it("computes skill damage and skill cost with equipment bonuses exactly", async () => {
    const skill = character({ standard: 99, skill: 200, skillCost: 7 });
    RPGCharacter.make.mockReturnValue(skill);
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({
        atk_percent: 0.5,
        cost_reduction: 2,
        exp_bonus: 3,
      })
    );

    await AttackService.attack({ userId: USER, roundId: 2, attackType: "skill" });

    expect(skill.getStandardDamage).not.toHaveBeenCalled();
    expect(skill.getSkillOneDamage).toHaveBeenCalledTimes(1);
    expect(BattleService.attack).toHaveBeenCalledWith({
      userId: USER,
      attackType: "skill",
      roundId: "2",
      rawDamage: 300,
      jobKey: "swordman",
      cost: 5,
      exp: 123,
    });
  });

  it("does not let negative or NaN bonuses make attack values invalid", async () => {
    RPGCharacter.make.mockReturnValue(character({ standard: 10 }));
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({
        atk_percent: -3,
        cost_reduction: Number.NaN,
        exp_bonus: Number.NaN,
      })
    );

    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(BattleService.attack).toHaveBeenCalledWith(
      expect.objectContaining({
        rawDamage: 10,
        jobKey: "swordman",
        cost: 10,
        exp: 120,
      })
    );
  });

  it("uses a level-one adventurer without creating missing minigame progress", async () => {
    MinigameService.findByUserId.mockResolvedValue(undefined);
    RPGCharacter.make.mockReturnValue(character({ standard: 20 }));

    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(RPGCharacter.make).toHaveBeenCalledWith("adventurer", { level: 1 });
    expect(MinigameService.createByUserId).not.toHaveBeenCalled();
  });

  it("reserves the 5 second Redis NX cooldown before doing any work", async () => {
    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(redis.set).toHaveBeenCalledTimes(1);
    const [key, token, options] = callArgs(redis.set);
    expect(key).toBe(`world-boss:cooldown:${USER}`);
    // node-redis sends this as `SET key token EX 5 NX`; the flat { EX, NX } form is deprecated.
    expect(options).toEqual({ expiration: { type: "EX", value: 5 }, condition: "NX" });
    // The value is an ownership token, not a constant: release must be a
    // compare-and-delete so a late release cannot wipe a successor's reservation.
    expect(typeof token).toBe("string");
    expect(token).not.toHaveLength(0);
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it("uses a distinct cooldown token per attempt", async () => {
    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });
    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(callArgs(redis.set)[1]).not.toBe(callArgs(redis.set, 1)[1]);
  });

  it("fails with ATTACK_COOLDOWN and no work when the NX reservation misses", async () => {
    redis.set.mockResolvedValue(null);

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "ATTACK_COOLDOWN" });
    expect(MinigameService.findByUserId).not.toHaveBeenCalled();
    expect(BattleService.attack).not.toHaveBeenCalled();
  });

  it("rethrows a Redis failure instead of disabling the cooldown guard", async () => {
    const failure = new Error("redis unavailable");
    redis.set.mockRejectedValue(failure);

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toBe(failure);
    expect(BattleService.attack).not.toHaveBeenCalled();
  });

  it("never precomputes the daily quota — the transaction is the only authority", async () => {
    // The BattleService mock deliberately exposes no getRemainingDailyCost, so a
    // reintroduced precheck would throw TypeError here instead of passing quietly.
    expect(BattleService.getRemainingDailyCost).toBeUndefined();

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).resolves.toMatchObject({ result: result() });
    expect(BattleService.attack).toHaveBeenCalledTimes(1);
  });

  it("propagates the service's own race-safe daily rejection", async () => {
    BattleService.attack.mockRejectedValue(error("DAILY_LIMIT_EXCEEDED"));

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "DAILY_LIMIT_EXCEEDED" });
  });

  it.each(["ROUND_STALE", "ROUND_CLEARED", "DAILY_LIMIT_EXCEEDED"])(
    "gives the cooldown back on %s so the next legitimate tap is not blocked",
    async code => {
      BattleService.attack.mockRejectedValue(error(code));

      await expect(
        AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
      ).rejects.toMatchObject({ code });

      const token = callArgs(redis.set)[1];
      expect(redis.eval).toHaveBeenCalledTimes(1);
      const [script, args] = callArgs(redis.eval);
      // Compare-and-delete on our own token, never a bare DEL.
      expect(script).toMatch(/GET/);
      expect(script).toMatch(/DEL/);
      expect(args).toEqual({ keys: [`world-boss:cooldown:${USER}`], arguments: [token] });
    }
  );

  it.each(["ROUND_NOT_FOUND", "NO_ACTIVE_SEASON", "SEASON_ENDED", "INVALID_MAX_HP"])(
    "keeps the cooldown on %s, which a legitimate client cannot reach",
    async code => {
      BattleService.attack.mockRejectedValue(error(code));

      await expect(
        AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
      ).rejects.toMatchObject({ code });
      expect(redis.eval).not.toHaveBeenCalled();
    }
  );

  it("keeps the cooldown on a non-domain failure", async () => {
    BattleService.attack.mockRejectedValue(new Error("deadlock found"));

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toThrow("deadlock found");
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it("still reports the domain error when the cooldown release itself fails", async () => {
    const warn = jest.spyOn(DefaultLogger, "warn").mockImplementation();
    redis.eval.mockRejectedValue(new Error("redis unavailable"));
    BattleService.attack.mockRejectedValue(error("ROUND_CLEARED"));

    await expect(
      AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "ROUND_CLEARED" });
    expect(warn).toHaveBeenCalledWith(
      "[world-boss-attack] cooldown release failed",
      expect.objectContaining({ key: `world-boss:cooldown:${USER}` })
    );
    warn.mockRestore();
  });

  it("never releases the cooldown after a successful attack", async () => {
    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(redis.eval).not.toHaveBeenCalled();
  });

  it.each(["ROUND_NOT_FOUND", "ROUND_STALE", "ROUND_CLEARED", "NO_ACTIVE_SEASON"])(
    "propagates %s so the transport can map it, and queues nothing",
    async code => {
      BattleService.attack.mockRejectedValue(error(code));

      await expect(
        AttackService.attack({ userId: USER, roundId: 2, attackType: "standard", groupId: GROUP })
      ).rejects.toMatchObject({ code });
      expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    }
  );

  it("returns the attack result, latest reward and announcement flag", async () => {
    const reward = partial<SettledReward>({ rewardId: "9", seasonName: "春季" });
    SeasonService.getLatestSettledResult.mockResolvedValue(reward);

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
    });

    expect(response).toEqual({
      result: result(),
      announcementQueued: false,
      latestReward: reward,
    });
    expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(USER, "boss_attack", {
      feature: "world_boss",
    });
  });

  it("keeps the attack successful when achievement evaluation and reward lookup fail", async () => {
    AchievementEngineService.evaluate.mockRejectedValue(new Error("achievement down"));
    SeasonService.getLatestSettledResult.mockRejectedValue(new Error("reward down"));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
    });

    expect(response.result).toEqual(result());
    expect(response.latestReward).toBeNull();
  });
});

describe("WorldBossAttackService.getLoadout", () => {
  it("reads the player's job, level and both attack costs after equipment cost_reduction", async () => {
    RPGCharacter.make.mockReturnValue(
      characterWithSkill({ cost: 12, name: "震地斬擊", description: "重擊" })
    );
    MinigameService.findByUserId.mockResolvedValue(
      partial<ProgressWithJob>({ level: 8, job_key: "swordman" })
    );
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({ cost_reduction: 3 })
    );

    const loadout = await AttackService.getLoadout(USER);

    expect(MinigameService.findByUserId).toHaveBeenCalledWith(USER);
    expect(EquipmentService.getEquipmentBonuses).toHaveBeenCalledWith(USER);
    expect(RPGCharacter.make).toHaveBeenCalledWith("swordman", { level: 8 });
    expect(loadout).toEqual({
      jobKey: "swordman",
      level: 8,
      costs: { standardCost: 7, skillCost: 9, skillName: "震地斬擊", skillDescription: "重擊" },
    });
  });

  it("is a level 1 adventurer for a player who never picked a job", async () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 8, name: "奮力揮擊" }));
    MinigameService.findByUserId.mockResolvedValue(undefined);
    EquipmentService.getEquipmentBonuses.mockResolvedValue(partial<EquipmentBonuses>({}));

    const loadout = await AttackService.getLoadout(USER);

    expect(RPGCharacter.make).toHaveBeenCalledWith("adventurer", { level: 1 });
    expect(loadout).toMatchObject({ jobKey: "adventurer", level: 1 });
    expect(loadout.costs).toMatchObject({ standardCost: 10, skillCost: 8 });
  });

  it("reports level 1 for a progress row without a level", async () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 8, name: "奮力揮擊" }));
    MinigameService.findByUserId.mockResolvedValue(
      partial<ProgressWithJob>({ level: stub(null), job_key: "thief" })
    );
    EquipmentService.getEquipmentBonuses.mockResolvedValue(partial<EquipmentBonuses>({}));

    expect(await AttackService.getLoadout(USER)).toMatchObject({ jobKey: "thief", level: 1 });
  });

  it("tolerates missing equipment bonuses", async () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 8, name: "奮力揮擊" }));
    MinigameService.findByUserId.mockResolvedValue(
      partial<ProgressWithJob>({ level: 2, job_key: "adventurer" })
    );
    EquipmentService.getEquipmentBonuses.mockResolvedValue(stub(null));

    expect((await AttackService.getLoadout(USER)).costs).toMatchObject({
      standardCost: 10,
      skillCost: 8,
    });
  });

  it.each(["standard", "skill"])(
    "quotes the same %s cost the attack then charges",
    async attackType => {
      RPGCharacter.make.mockReturnValue(character({ standard: 40, skillCost: 9 }));
      EquipmentService.getEquipmentBonuses.mockResolvedValue(
        partial<EquipmentBonuses>({
          atk_percent: 0,
          cost_reduction: 2,
          exp_bonus: 0,
        })
      );
      MinigameService.findByUserId.mockResolvedValue(
        partial<ProgressWithJob>({ level: 3, job_key: "adventurer" })
      );

      const { costs } = await AttackService.getLoadout(USER);
      await AttackService.attack({ userId: USER, roundId: 2, attackType });

      const charged = callArgs(BattleService.attack)[0]?.cost;
      expect(attackType === "skill" ? costs.skillCost : costs.standardCost).toBe(charged);
    }
  );

  it("fails when the player's progress cannot be read", async () => {
    MinigameService.findByUserId.mockRejectedValue(new Error("db down"));
    EquipmentService.getEquipmentBonuses.mockResolvedValue(partial<EquipmentBonuses>({}));

    await expect(AttackService.getLoadout(USER)).rejects.toThrow("db down");
  });
});

describe("WorldBossAttackService.clearText", () => {
  const cleared = (overrides: { cycleAdvanced?: boolean } = {}) => ({
    attackedCycleNo: 3,
    boss: { position: 2, name: "炎王" },
    cycleAdvanced: false,
    ...overrides,
  });

  it("names the attacker, the cycle and the boss", () => {
    expect(AttackService.clearText("玩家甲", cleared())).toBe(
      "玩家甲 擊破了第 3 輪 2 號王「炎王」！"
    );
  });

  it("says the whole cycle is down when the last boss falls", () => {
    expect(AttackService.clearText("玩家甲", cleared({ cycleAdvanced: true }))).toBe(
      "玩家甲 擊破第 3 輪最後一隻王「2 號 炎王」，本周回五王全滅！"
    );
  });
});

describe("WorldBossAttackService.resolveCosts", () => {
  it("returns standard/skill cost after equipment cost_reduction, plus the skill's display name", () => {
    RPGCharacter.make.mockReturnValue(character({ skillCost: 10 }));
    const costs = AttackService._internal.resolveCosts(
      { job_key: "swordman", level: 8 },
      { cost_reduction: 3 }
    );
    expect(RPGCharacter.make).toHaveBeenCalledWith("swordman", { level: 8 });
    expect(costs).toEqual({ standardCost: 7, skillCost: 7, skillName: undefined });
  });

  it("reads the skill's actual name field, not a hardcoded string", () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 20, name: "致命一擊" }));
    const costs = AttackService._internal.resolveCosts(
      { job_key: "thief", level: 5 },
      { cost_reduction: 0 }
    );
    expect(costs.skillName).toBe("致命一擊");
    expect(costs.standardCost).toBe(10);
    expect(costs.skillCost).toBe(20);
  });

  it("never returns a cost below 1, even with a cost_reduction larger than the base cost", () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 8, name: "奮力揮擊" }));
    const costs = AttackService._internal.resolveCosts(
      { job_key: "adventurer", level: 1 },
      { cost_reduction: 999 }
    );
    expect(costs.standardCost).toBe(1);
    expect(costs.skillCost).toBe(1);
  });

  it("treats a missing/negative/NaN cost_reduction as 0 — never lets a bad bonus inflate cost", () => {
    RPGCharacter.make.mockReturnValue(characterWithSkill({ cost: 8, name: "奮力揮擊" }));
    for (const bonuses of [undefined, {}, { cost_reduction: -5 }, { cost_reduction: NaN }]) {
      const costs = AttackService._internal.resolveCosts(
        { job_key: "adventurer", level: 1 },
        bonuses
      );
      expect(costs.standardCost).toBe(10);
      expect(costs.skillCost).toBe(8);
    }
  });

  it("produces the exact same standardCost as attackInput's standard-attack baseCost path", async () => {
    // resolveCosts and attackInput must never drift — both are called with identical
    // progress/bonuses shapes and must agree on the number a player will actually pay.
    RPGCharacter.make.mockReturnValue(character({ standard: 40, skillCost: 8 }));
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({
        atk_percent: 0,
        cost_reduction: 2,
        exp_bonus: 0,
      })
    );
    MinigameService.findByUserId.mockResolvedValue(
      partial<ProgressWithJob>({ level: 3, job_key: "adventurer" })
    );

    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });
    const actualCostPaid = callArgs(BattleService.attack)[0]?.cost;

    const costs = AttackService._internal.resolveCosts(
      { job_key: "adventurer", level: 3 },
      { cost_reduction: 2 }
    );
    expect(costs.standardCost).toBe(actualCostPaid);
  });
});

describe("WorldBossAttackService — announcement gating", () => {
  const cleared = { cleared: true };

  it("enqueues a single-boss clear when the client groupId matches the server's record", async () => {
    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
      displayName: "  漢城  ",
    });

    expect(redis.get).not.toHaveBeenCalled();
    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(response.announcementQueued).toBe(false);

    BattleService.attack.mockResolvedValue(result(cleared));
    const clearedResponse = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
      displayName: "  漢城  ",
    });

    expect(redis.get).toHaveBeenCalledWith(`chat:last-group:${USER}`);
    expect(broadcastQueue.pushEvent).toHaveBeenCalledTimes(1);
    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(GROUP, {
      type: "world_boss_clear",
      userId: USER,
      text: "漢城 擊破了第 3 輪 2 號王「冰狼」！",
      payload: { cycleNo: 3, position: 2, cycleAdvanced: false },
    });
    expect(clearedResponse.announcementQueued).toBe(true);
    expectReplyOnlyDelivery();
  });

  it("enqueues exactly one full-clear announcement when the cycle advanced", async () => {
    BattleService.attack.mockResolvedValue(result({ cleared: true, cycleAdvanced: true }));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
      displayName: "漢城",
    });

    expect(broadcastQueue.pushEvent).toHaveBeenCalledTimes(1);
    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(GROUP, {
      type: "world_boss_clear",
      userId: USER,
      text: "漢城 擊破第 3 輪最後一隻王「2 號 冰狼」，本周回五王全滅！",
      payload: { cycleNo: 3, position: 2, cycleAdvanced: true },
    });
    expect(response.announcementQueued).toBe(true);
  });

  it("never puts private state in the public announcement text", async () => {
    BattleService.attack.mockResolvedValue(
      result({
        cleared: true,
        seasonTotalDamage: "987654",
        daily: { limit: 100, used: 42, remaining: 58 },
        levelResult: { levelUp: true, newLevel: 12 },
      })
    );

    await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
      displayName: "漢城",
    });

    const { text, payload } = callArgs(broadcastQueue.pushEvent)[1];
    expect(text).toContain("漢城");
    expect(text).toContain("冰狼");
    expect(text).toContain("第 3 輪");
    for (const forbidden of ["987654", "42", "58", "額度", "EXP", "Lv.", "女神石", "獎勵"]) {
      expect(text).not.toContain(forbidden);
    }
    expect(Object.keys(payload as object)).toEqual(["cycleNo", "position", "cycleAdvanced"]);
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
    ["a user id", `U${"a".repeat(32)}`],
    ["a room id", ROOM],
    ["a short id", "Cabc"],
    ["uppercase hex", `C${"A".repeat(32)}`],
    ["a different group", OTHER_GROUP],
  ])("does not enqueue when the client groupId is %s, but still succeeds", async (_l, groupId) => {
    BattleService.attack.mockResolvedValue(result(cleared));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId,
      displayName: "漢城",
    });

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(response.announcementQueued).toBe(false);
    expect(response.result.cleared).toBe(true);
  });

  it("does not announce into a room even when it is the user's last known source", async () => {
    // Rooms are out of scope for the world boss board; matching the server's
    // record must not be enough to make a room a valid destination.
    redis.get.mockResolvedValue(ROOM);
    BattleService.attack.mockResolvedValue(result(cleared));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: ROOM,
      displayName: "漢城",
    });

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(response.announcementQueued).toBe(false);
  });

  it("never falls back to the last known group when the client named none", async () => {
    redis.get.mockResolvedValue(GROUP);
    BattleService.attack.mockResolvedValue(result(cleared));

    await AttackService.attack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
  });

  it("does not enqueue when the server has no record of a last group", async () => {
    redis.get.mockResolvedValue(null);
    BattleService.attack.mockResolvedValue(result(cleared));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(response.announcementQueued).toBe(false);
  });

  it("does not enqueue for a normal, non-clearing hit", async () => {
    await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(redis.get).not.toHaveBeenCalled();
  });

  it("keeps the attack successful and observable when the queue push fails", async () => {
    const warn = jest.spyOn(DefaultLogger, "warn").mockImplementation();
    broadcastQueue.pushEvent.mockRejectedValue(new Error("redis LPUSH failed"));
    BattleService.attack.mockResolvedValue(result(cleared));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(response.result.cleared).toBe(true);
    expect(response.announcementQueued).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      "[world-boss-attack] clear announcement failed",
      expect.objectContaining({ userId: USER, roundId: "2" })
    );
    // The warning must not carry credentials or the raw event body.
    expect(JSON.stringify(warn.mock.calls[0])).not.toMatch(/cookie|token|session/i);
    warn.mockRestore();
  });

  it("reports announcementQueued false when the queue silently drops the event", async () => {
    broadcastQueue.pushEvent.mockResolvedValue(false);
    BattleService.attack.mockResolvedValue(result(cleared));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(response.announcementQueued).toBe(false);
  });
});

describe("WorldBossAttackService — display name resolution", () => {
  beforeEach(() => {
    BattleService.attack.mockResolvedValue(result({ cleared: true }));
  });

  it("prefers the trimmed authenticated session name without touching the user table", async () => {
    await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
      displayName: "  漢城  ",
    });

    expect(UserModel.getProfile).not.toHaveBeenCalled();
    expect(callArgs(broadcastQueue.pushEvent)[1].text).toContain("漢城");
  });

  it.each([undefined, null, "", "   ", 123])(
    "falls back to the stored display name when the session name is %p",
    async displayName => {
      UserModel.getProfile.mockResolvedValue(partial<UserProfile>({ displayName: " 資料庫名 " }));

      await AttackService.attack({
        userId: USER,
        roundId: 2,
        attackType: "standard",
        groupId: GROUP,
        displayName,
      });

      expect(UserModel.getProfile).toHaveBeenCalledWith(USER);
      expect(callArgs(broadcastQueue.pushEvent)[1].text).toContain("資料庫名");
    }
  );

  it.each<[string, UserProfile | null]>([
    ["no row", null],
    ["a blank name", { displayName: "  ", pictureUrl: null }],
  ])("falls back to 未知玩家 when the user table returns %s", async (_l, profile) => {
    UserModel.getProfile.mockResolvedValue(profile);

    await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(callArgs(broadcastQueue.pushEvent)[1].text).toContain("未知玩家");
  });

  it("falls back to 未知玩家 rather than failing when the user lookup throws", async () => {
    UserModel.getProfile.mockRejectedValue(new Error("db down"));

    const response = await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(callArgs(broadcastQueue.pushEvent)[1].text).toContain("未知玩家");
    expect(response.announcementQueued).toBe(true);
  });

  it("never calls a LINE profile API to resolve a name", async () => {
    UserModel.getProfile.mockResolvedValue(null);

    await AttackService.attack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
      groupId: GROUP,
    });

    expect(mockLineClient.pushMessage).not.toHaveBeenCalled();
    expect(Object.keys(mockLineClient)).not.toContain("getGroupMemberProfile");
    expectReplyOnlyDelivery();
  });
});

describe("WorldBossAttackService.autoAttack — cron-only, no cooldown", () => {
  it("validates userId/attackType/roundId exactly like attack(), before touching Redis or BattleService", async () => {
    await expect(
      AttackService.autoAttack({ userId: "", roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "INVALID_USER" });
    await expect(
      AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "ultimate" })
    ).rejects.toMatchObject({ code: "INVALID_ATTACK_TYPE" });
    await expect(
      AttackService.autoAttack({ userId: USER, roundId: "abc", attackType: "standard" })
    ).rejects.toMatchObject({ code: "INVALID_ROUND_ID" });
    expect(redis.set).not.toHaveBeenCalled();
    expect(BattleService.attack).not.toHaveBeenCalled();
  });

  it("never touches the Redis cooldown at all — no reservation, no release, even on a no-attack error", async () => {
    await AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" });
    expect(redis.set).not.toHaveBeenCalled();

    BattleService.attack.mockRejectedValueOnce(error("ROUND_CLEARED"));
    await expect(
      AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "ROUND_CLEARED" });
    expect(redis.set).not.toHaveBeenCalled();
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it("runs back-to-back without any cooldown blocking a second call for the same user", async () => {
    await AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" });
    await AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" });
    expect(BattleService.attack).toHaveBeenCalledTimes(2);
  });

  it("computes damage/cost/exp identically to attack() (same attackInput seam)", async () => {
    RPGCharacter.make.mockReturnValue(character({ standard: 50, skill: 400, skillCost: 12 }));
    EquipmentService.getEquipmentBonuses.mockResolvedValue(
      partial<EquipmentBonuses>({
        atk_percent: 0.1,
        cost_reduction: 4,
        exp_bonus: 2,
      })
    );

    await AttackService.autoAttack({ userId: USER, roundId: 9, attackType: "standard" });

    expect(BattleService.attack).toHaveBeenCalledWith({
      userId: USER,
      attackType: "standard",
      roundId: "9",
      rawDamage: 55,
      jobKey: "swordman",
      cost: 6,
      exp: 122,
    });
  });

  it("is silent: never queues a group announcement even when the caller could have supplied a groupId", async () => {
    BattleService.attack.mockResolvedValue(result({ cleared: true }));

    const response = await AttackService.autoAttack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
    });

    expect(redis.get).not.toHaveBeenCalled();
    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
    expect(response.announcementQueued).toBe(false);
  });

  it("autoAttack does not accept a groupId parameter at all (always silent by construction)", async () => {
    BattleService.attack.mockResolvedValue(result({ cleared: true }));

    // Even if a caller mistakenly passed groupId, the function signature ignores it —
    // this is the actual silence guarantee, not just "nobody happens to pass one".
    const request = { userId: USER, roundId: 2, attackType: "standard", groupId: GROUP };
    await AttackService.autoAttack(request);

    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
  });

  it("still evaluates achievements exactly like attack() (post-commit, same event/context)", async () => {
    await AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" });

    expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(USER, "boss_attack", {
      feature: "world_boss",
    });
  });

  it("still returns latestReward, degrading to null on lookup failure like attack()", async () => {
    const reward = partial<SettledReward>({ rewardId: "3", seasonName: "夏季" });
    SeasonService.getLatestSettledResult.mockResolvedValueOnce(reward);
    const withReward = await AttackService.autoAttack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
    });
    expect(withReward.latestReward).toEqual(reward);

    SeasonService.getLatestSettledResult.mockRejectedValueOnce(new Error("reward down"));
    const withoutReward = await AttackService.autoAttack({
      userId: USER,
      roundId: 2,
      attackType: "standard",
    });
    expect(withoutReward.latestReward).toBeNull();
  });

  it("propagates DAILY_LIMIT_EXCEEDED and NO_ACTIVE_SEASON exactly as attack() does", async () => {
    BattleService.attack.mockRejectedValueOnce(error("DAILY_LIMIT_EXCEEDED"));
    await expect(
      AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "DAILY_LIMIT_EXCEEDED" });

    BattleService.attack.mockRejectedValueOnce(error("NO_ACTIVE_SEASON"));
    await expect(
      AttackService.autoAttack({ userId: USER, roundId: 2, attackType: "standard" })
    ).rejects.toMatchObject({ code: "NO_ACTIVE_SEASON" });
  });
});
