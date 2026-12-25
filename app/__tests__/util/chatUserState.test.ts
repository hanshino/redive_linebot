import * as ChatUserData from "../../src/model/application/ChatUserData";
import type { ChatUserDataRow } from "../../src/model/application/ChatUserData";
import * as UserBlessing from "../../src/model/application/UserBlessing";
import * as chatUserState from "../../src/service/chatUserState";
import type { ChatUserState } from "../../src/service/chatUserState";
import { mysql } from "../../src/util/mysql";
import { redis as redisClient } from "../../src/util/redis";
import { partial, stub } from "../helpers/partial";

const redis = jest.mocked(redisClient);

/** Answers the passed-trial rewards query and the prestige_trials lookup by id. */
function primeQueries({ passed = [], trial }: { passed?: object[]; trial?: object } = {}): void {
  jest.mocked(mysql.raw).mockImplementation(
    stub((sql: string) => {
      if (sql.includes("from `user_prestige_trials`")) return Promise.resolve([passed]);
      if (sql.includes("from `prestige_trials`")) return Promise.resolve([trial ? [trial] : []]);
      return Promise.reject(new Error(`unexpected query ${sql}`));
    })
  );
}

describe("chatUserState", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("STATE_KEY", () => {
    it("formats key with userId prefix", () => {
      expect(chatUserState.STATE_KEY("Uabc")).toBe("CHAT_USER_STATE_Uabc");
    });
  });

  describe("hydrate", () => {
    it("returns all-zero default state for unknown user", async () => {
      jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(undefined);
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
      primeQueries();

      const state = await chatUserState.hydrate("Unew");
      expect(state).toEqual({
        user_id: "Unew",
        prestige_count: 0,
        current_level: 0,
        current_exp: 0,
        created_at: null,
        blessings: [],
        active_trial_id: null,
        active_trial_star: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
        permanent_xp_multiplier: 0,
        rhythm_mastery: false,
        group_bonus_double: false,
      });
    });

    it("aggregates passed-trial rewards into state fields", async () => {
      jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
        partial<ChatUserDataRow>({
          user_id: "Uold",
          prestige_count: 2,
          current_level: 40,
          current_exp: 4320,
          active_trial_id: null,
          active_trial_started_at: null,
          active_trial_exp_progress: 0,
        })
      );
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1, 4]);

      const passedRows = [
        { star: 2, reward_meta: JSON.stringify({ type: "permanent_xp_multiplier", value: 0.1 }) },
        {
          star: 3,
          reward_meta: JSON.stringify({
            type: "cooldown_tier_override",
            tiers: { "2-4": 0.7, "4-6": 0.9 },
          }),
        },
      ];
      primeQueries({ passed: passedRows });

      const state = await chatUserState.hydrate("Uold");
      expect(state.prestige_count).toBe(2);
      expect(state.current_level).toBe(40);
      expect(state.current_exp).toBe(4320);
      expect(state.blessings).toEqual([1, 4]);
      expect(state.permanent_xp_multiplier).toBeCloseTo(0.1, 5);
      expect(state.rhythm_mastery).toBe(true);
      expect(state.group_bonus_double).toBe(false);
    });

    it("resolves active_trial_star from prestige_trials when trial is active", async () => {
      jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
        partial<ChatUserDataRow>({
          user_id: "Uactive",
          prestige_count: 1,
          current_level: 50,
          current_exp: 6750,
          active_trial_id: 3,
          active_trial_started_at: new Date("2026-04-10T00:00:00Z"),
          active_trial_exp_progress: 1200,
        })
      );
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1]);

      primeQueries({ trial: { id: 3, star: 3 } });

      const state = await chatUserState.hydrate("Uactive");
      expect(state.active_trial_id).toBe(3);
      expect(state.active_trial_star).toBe(3);
      expect(state.active_trial_exp_progress).toBe(1200);
      expect(mysql.raw).toHaveBeenCalledWith(
        "select * from `prestige_trials` where `id` = ? limit ?",
        [3, 1]
      );
    });

    it("sums multiple permanent_xp_multiplier rewards (★2 + ★5 = +0.25)", async () => {
      jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
        partial<ChatUserDataRow>({
          user_id: "Uboth",
          prestige_count: 4,
          current_level: 0,
          current_exp: 0,
          active_trial_id: null,
          active_trial_started_at: null,
          active_trial_exp_progress: 0,
        })
      );
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1, 2, 4, 5]);

      const passedRows = [
        { star: 2, reward_meta: JSON.stringify({ type: "permanent_xp_multiplier", value: 0.1 }) },
        { star: 5, reward_meta: JSON.stringify({ type: "permanent_xp_multiplier", value: 0.15 }) },
        { star: 4, reward_meta: JSON.stringify({ type: "group_bonus_double" }) },
      ];
      primeQueries({ passed: passedRows });

      const state = await chatUserState.hydrate("Uboth");
      expect(state.permanent_xp_multiplier).toBeCloseTo(0.25, 5);
      expect(state.group_bonus_double).toBe(true);
      expect(state.rhythm_mastery).toBe(false);
    });
  });

  describe("load", () => {
    it("returns cached JSON when Redis has value", async () => {
      const cached = {
        user_id: "Uc",
        prestige_count: 3,
        current_level: 70,
        current_exp: 13230,
        blessings: [1, 2, 6],
        active_trial_id: null,
        active_trial_star: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
        permanent_xp_multiplier: 0.1,
        rhythm_mastery: false,
        group_bonus_double: false,
      };
      redis.get.mockResolvedValueOnce(JSON.stringify(cached));
      const hydrateSpy = jest.spyOn(chatUserState, "hydrate");

      const state = await chatUserState.load("Uc");
      expect(state).toEqual(cached);
      expect(hydrateSpy).not.toHaveBeenCalled();
    });

    it("falls through to hydrate when cached value has wrong shape", async () => {
      // e.g. key collision with an unrelated writer — cached JSON is valid but not a state
      redis.get.mockResolvedValueOnce(JSON.stringify({ foo: "bar" }));
      const fallback = partial<ChatUserState>({
        user_id: "Ushape",
        prestige_count: 0,
        current_level: 0,
        current_exp: 0,
        blessings: [],
        active_trial_id: null,
        active_trial_star: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
        permanent_xp_multiplier: 0,
        rhythm_mastery: false,
        group_bonus_double: false,
      });
      jest.spyOn(chatUserState, "hydrate").mockResolvedValueOnce(fallback);

      const state = await chatUserState.load("Ushape");
      expect(state).toEqual(fallback);
    });

    it("hydrates and caches on cache miss", async () => {
      redis.get.mockResolvedValueOnce(null);
      const hydrated = partial<ChatUserState>({
        user_id: "Um",
        prestige_count: 0,
        current_level: 0,
        current_exp: 0,
        blessings: [],
        active_trial_id: null,
        active_trial_star: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
        permanent_xp_multiplier: 0,
        rhythm_mastery: false,
        group_bonus_double: false,
      });
      jest.spyOn(chatUserState, "hydrate").mockResolvedValueOnce(hydrated);

      const state = await chatUserState.load("Um");
      expect(state).toEqual(hydrated);
      expect(redis.set).toHaveBeenCalledWith("CHAT_USER_STATE_Um", JSON.stringify(hydrated), {
        expiration: { type: "EX", value: 600 },
      });
    });
  });

  describe("invalidate", () => {
    it("calls redis.del with the correct key", async () => {
      await chatUserState.invalidate("Uinv");
      expect(redis.del).toHaveBeenCalledWith("CHAT_USER_STATE_Uinv");
    });
  });
});
