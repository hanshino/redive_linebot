import * as ChatExpUnit from "../../../model/chatlevel/ChatExpUnit";
import * as ChatUserData from "../../../model/chatlevel/ChatUserData";
import type { ChatUserDataRow } from "../../../model/chatlevel/ChatUserData";
import * as PrestigeBlessing from "../../../model/chatlevel/PrestigeBlessing";
import type { PrestigeBlessingRow } from "../../../model/chatlevel/PrestigeBlessing";
import * as PrestigeTrial from "../../../model/chatlevel/PrestigeTrial";
import type { PrestigeTrialRow } from "../../../model/chatlevel/PrestigeTrial";
import * as UserBlessing from "../../../model/chatlevel/UserBlessing";
import * as UserPrestigeHistory from "../../../model/chatlevel/UserPrestigeHistory";
import type { UserPrestigeHistoryRow } from "../../../model/chatlevel/UserPrestigeHistory";
import * as UserPrestigeTrial from "../../../model/chatlevel/UserPrestigeTrial";
import type { UserPrestigeTrialRow } from "../../../model/chatlevel/UserPrestigeTrial";
import * as AchievementEngineService from "../../achievement/AchievementEngineService";
import type { UnlockByKeyResult } from "../../achievement/AchievementEngineService";
import * as chatUserState from "../chatUserState";
import * as PrestigeService from "../PrestigeService";
import * as broadcastQueue from "../../../util/broadcastQueue";
import { mysql } from "../../../util/mysql";
import { redis as redisClient } from "../../../util/redis";
import { partial } from "../../../../__tests__/helpers/partial";

const redis = jest.mocked(redisClient);

describe("PrestigeService.startTrial", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  it("inserts user_prestige_trials row + updates chat_user_data + invalidates state + emits trial_enter", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 50,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        display_name: "啟程",
        star: 1,
        required_exp: 2000,
        duration_days: 60,
      })
    );
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeTrial, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Glast");

    const result = await PrestigeService.startTrial("Uabc", 1);

    expect(UserPrestigeTrial.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "Uabc",
        trial_id: 1,
        status: "active",
        final_exp_progress: 0,
      }),
      expect.anything()
    );
    const upsertArgs = jest.mocked(ChatUserData.upsert).mock.calls[0];
    expect(upsertArgs?.[0]).toBe("Uabc");
    expect(upsertArgs?.[1].active_trial_id).toBe(1);
    expect(upsertArgs?.[1].active_trial_exp_progress).toBe(0);
    expect(upsertArgs?.[1].active_trial_started_at).toBeInstanceOf(Date);

    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uabc");

    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Glast",
      expect.objectContaining({
        type: "trial_enter",
        userId: "Uabc",
        flex: expect.objectContaining({
          altText: expect.stringContaining("啟程"),
          contents: expect.objectContaining({ type: "bubble", size: "deca" }),
        }),
        payload: { trialId: 1, trialStar: 1, trialSlug: "departure" },
      })
    );

    expect(result.ok).toBe(true);
    expect(result.trial.id).toBe(1);
    expect(result.groupId).toBe("Glast");
  });

  it("emits broadcast with null groupId when chat:last-group is not cached", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 50,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        display_name: "啟程",
        star: 1,
        required_exp: 2000,
        duration_days: 60,
      })
    );
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeTrial, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce(null);

    const result = await PrestigeService.startTrial("Uabc", 1);

    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(null, expect.any(Object));
    expect(result.groupId).toBeNull();
  });

  it("throws AWAKENED when prestige_count >= 5", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 5,
        active_trial_id: null,
      })
    );

    await expect(PrestigeService.startTrial("Uabc", 1)).rejects.toMatchObject({
      code: "AWAKENED",
    });
  });

  it("throws AWAKENED when chat_user_data row is missing", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(undefined);

    await expect(PrestigeService.startTrial("Uabc", 1)).rejects.toMatchObject({
      code: "AWAKENED",
    });
  });

  it("throws INVALID_TRIAL when trialId is not in prestige_trials", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(undefined);

    await expect(PrestigeService.startTrial("Uabc", 99)).rejects.toMatchObject({
      code: "INVALID_TRIAL",
    });
  });

  it("throws ALREADY_ACTIVE when chat_user_data.active_trial_id is set", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        active_trial_id: 2,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        star: 1,
        required_exp: 2000,
      })
    );

    await expect(PrestigeService.startTrial("Uabc", 1)).rejects.toMatchObject({
      code: "ALREADY_ACTIVE",
    });
  });

  it("throws ALREADY_PASSED when user already passed this trial", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        star: 1,
        required_exp: 2000,
      })
    );
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([{ id: 10, trial_id: 1, status: "passed" }])
      );

    await expect(PrestigeService.startTrial("Uabc", 1)).rejects.toMatchObject({
      code: "ALREADY_PASSED",
    });
  });

  it("throws LEVEL_GATE when current_level < 50", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 49,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        star: 1,
        required_exp: 2000,
      })
    );
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);

    await expect(PrestigeService.startTrial("Uabc", 1)).rejects.toMatchObject({
      code: "LEVEL_GATE",
    });
  });

  it("throws PENDING_PRESTIGE when a passed trial has not been consumed by prestige yet", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 2,
        slug: "hardship",
        star: 2,
        required_exp: 3000,
      })
    );
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([{ id: 10, trial_id: 1, status: "passed" }])
      );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);

    await expect(PrestigeService.startTrial("Uabc", 2)).rejects.toMatchObject({
      code: "PENDING_PRESTIGE",
    });
  });

  it("permits a new trial when the previous pass has already been consumed by prestige", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 1,
        current_level: 50,
        active_trial_id: null,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 2,
        slug: "hardship",
        display_name: "刻苦",
        star: 2,
        required_exp: 3000,
        duration_days: 60,
      })
    );
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([{ id: 10, trial_id: 1, status: "passed" }])
      );
    jest
      .spyOn(UserPrestigeHistory, "listByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeHistoryRow[]>([
          { trial_id: 1, blessing_id: 1, prestige_count_after: 1 },
        ])
      );
    jest.spyOn(UserPrestigeTrial, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Glast");

    const result = await PrestigeService.startTrial("Uabc", 2);
    expect(result.ok).toBe(true);
    expect(result.trial.id).toBe(2);
  });
});

describe("PrestigeService.forfeitTrial", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  it("marks row forfeited, clears chat_user_data, invalidates state, no broadcast", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 2,
        active_trial_exp_progress: 1200,
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow>({
        id: 42,
        user_id: "Uabc",
        trial_id: 2,
        status: "active",
      })
    );
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    const result = await PrestigeService.forfeitTrial("Uabc");

    expect(UserPrestigeTrial.update).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        status: "forfeited",
        final_exp_progress: 1200,
      }),
      expect.anything()
    );
    const updateArgs = jest.mocked(UserPrestigeTrial.update).mock.calls[0]?.[1];
    expect(updateArgs?.ended_at).toBeInstanceOf(Date);

    const upsertArgs = jest.mocked(ChatUserData.upsert).mock.calls[0];
    expect(upsertArgs?.[0]).toBe("Uabc");
    expect(upsertArgs?.[1]).toEqual({
      active_trial_id: null,
      active_trial_started_at: null,
      active_trial_exp_progress: 0,
    });

    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uabc");
    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();

    expect(result).toEqual({ ok: true, trialId: 2 });
  });

  it("throws NO_ACTIVE_TRIAL when active_trial_id is null", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: null,
      })
    );

    await expect(PrestigeService.forfeitTrial("Uabc")).rejects.toMatchObject({
      code: "NO_ACTIVE_TRIAL",
    });
  });

  it("throws NO_ACTIVE_TRIAL when chat_user_data row is missing", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(undefined);

    await expect(PrestigeService.forfeitTrial("Uabc")).rejects.toMatchObject({
      code: "NO_ACTIVE_TRIAL",
    });
  });

  it("throws NO_ACTIVE_TRIAL when active row is missing despite active_trial_id set", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 2,
        active_trial_exp_progress: 0,
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(undefined);

    await expect(PrestigeService.forfeitTrial("Uabc")).rejects.toMatchObject({
      code: "NO_ACTIVE_TRIAL",
    });
  });
});

describe("PrestigeService.checkTrialCompletion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  it("returns completed:false when active_trial_id is null", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: null,
      })
    );
    const result = await PrestigeService.checkTrialCompletion("Uabc", "Ggroup1");
    expect(result).toEqual({ completed: false });
    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
  });

  it("returns completed:false when progress is below required_exp", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 1,
        active_trial_exp_progress: 1500,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        star: 1,
        required_exp: 2000,
        reward_meta: { type: "trigger_achievement", achievement_slug: "prestige_departure" },
      })
    );

    const result = await PrestigeService.checkTrialCompletion("Uabc", "Ggroup1");
    expect(result).toEqual({ completed: false });
  });

  it("passes the trial, clears active, emits trial_pass with groupIdHint", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 2,
        active_trial_exp_progress: 3100,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 2,
        slug: "hardship",
        star: 2,
        required_exp: 3000,
        reward_meta: { type: "permanent_xp_multiplier", value: 0.1 },
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow>({
        id: 55,
        user_id: "Uabc",
        trial_id: 2,
        status: "active",
      })
    );
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    const result = await PrestigeService.checkTrialCompletion("Uabc", "Ghint");

    expect(UserPrestigeTrial.update).toHaveBeenCalledWith(
      55,
      expect.objectContaining({
        status: "passed",
        final_exp_progress: 3100,
      }),
      expect.anything()
    );
    expect(ChatUserData.upsert).toHaveBeenCalledWith(
      "Uabc",
      expect.objectContaining({
        active_trial_id: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
      }),
      expect.anything()
    );
    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uabc");
    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Ghint",
      expect.objectContaining({
        type: "trial_pass",
        userId: "Uabc",
        text: "恭喜 TestUser 通過了 ★2 的試煉，永久解放 永久 XP +10%",
        payload: { trialId: 2, trialStar: 2, trialSlug: "hardship" },
      })
    );
    expect(result).toEqual({ completed: true, trialId: 2, trialStar: 2 });
  });

  it("falls back to chat:last-group when groupIdHint is null", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 1,
        active_trial_exp_progress: 2000,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 1,
        slug: "departure",
        star: 1,
        required_exp: 2000,
        reward_meta: { type: "trigger_achievement", achievement_slug: "prestige_departure" },
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow>({
        id: 10,
        trial_id: 1,
        status: "active",
      })
    );
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Gfallback");

    await PrestigeService.checkTrialCompletion("Uabc", null);

    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Gfallback",
      expect.objectContaining({ type: "trial_pass" })
    );
  });

  it("formats reward text for cooldown_tier_override as 律動精通", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 3,
        active_trial_exp_progress: 2500,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 3,
        slug: "rhythm",
        star: 3,
        required_exp: 2500,
        reward_meta: { type: "cooldown_tier_override", tiers: { "2-4": 0.7, "4-6": 0.9 } },
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow>({
        id: 11,
        status: "active",
      })
    );
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Gg",
      expect.objectContaining({
        text: "恭喜 TestUser 通過了 ★3 的試煉，永久解放 律動精通",
      })
    );
  });

  it("formats reward text for group_bonus_double as 群組加成翻倍", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: 4,
        active_trial_exp_progress: 2500,
      })
    );
    jest.spyOn(PrestigeTrial, "findById").mockResolvedValueOnce(
      partial<PrestigeTrialRow>({
        id: 4,
        slug: "solitude",
        star: 4,
        required_exp: 2500,
        reward_meta: { type: "group_bonus_double" },
      })
    );
    jest.spyOn(UserPrestigeTrial, "findActiveByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow>({
        id: 12,
        status: "active",
      })
    );
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Gg",
      expect.objectContaining({ text: "恭喜 TestUser 通過了 ★4 的試煉，永久解放 群組加成翻倍" })
    );
  });
});

describe("PrestigeService.prestige", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  it("prestige_count 0 → 1: claims FIFO passed trial, inserts history & blessing, emits prestige broadcast", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 100,
        current_exp: 130000,
        active_trial_id: null,
        created_at: new Date("2026-04-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 1,
        slug: "language_gift",
        display_name: "語言天賦",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([
          { id: 1, trial_id: 1, status: "passed", ended_at: new Date("2026-05-01T00:00:00Z") },
        ])
      );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Glast");

    const result = await PrestigeService.prestige("Uabc", 1);

    expect(UserBlessing.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "Uabc",
        blessing_id: 1,
        acquired_at_prestige: 1,
      }),
      expect.anything()
    );
    expect(UserPrestigeHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "Uabc",
        prestige_count_after: 1,
        trial_id: 1,
        blessing_id: 1,
        cycle_started_at: new Date("2026-04-01T00:00:00Z"),
      }),
      expect.anything()
    );
    expect(ChatUserData.upsert).toHaveBeenCalledWith(
      "Uabc",
      expect.objectContaining({
        prestige_count: 1,
        current_level: 0,
        current_exp: 0,
        awakened_at: null,
      }),
      expect.anything()
    );
    expect(broadcastQueue.pushEvent).toHaveBeenCalledWith(
      "Glast",
      expect.objectContaining({
        type: "prestige",
        userId: "Uabc",
        text: "恭喜 TestUser 完成第 1 次轉生，選擇了祝福『語言天賦』",
        payload: {
          prestigeCount: 1,
          trialId: 1,
          blessingId: 1,
          blessingSlug: "language_gift",
        },
      })
    );
    expect(broadcastQueue.pushEvent).toHaveBeenCalledTimes(1);

    expect(result).toEqual({
      ok: true,
      newPrestigeCount: 1,
      trialId: 1,
      blessingId: 1,
      awakened: false,
      groupId: "Glast",
    });
  });

  it("prestige_count 4 → 5: awakens, writes awakened_at, emits BOTH prestige and awakening", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uold",
        prestige_count: 4,
        current_level: 100,
        current_exp: 130000,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 5,
        slug: "rhythm_spring",
        display_name: "節律之泉",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1, 2, 4, 6]);
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow[]>([
        { id: 10, trial_id: 1, ended_at: new Date("2026-02-01T00:00:00Z") },
        { id: 11, trial_id: 2, ended_at: new Date("2026-03-01T00:00:00Z") },
        { id: 12, trial_id: 3, ended_at: new Date("2026-04-01T00:00:00Z") },
        { id: 13, trial_id: 4, ended_at: new Date("2026-05-01T00:00:00Z") },
        { id: 14, trial_id: 5, ended_at: new Date("2026-06-01T00:00:00Z") },
      ])
    );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow[]>([
        { prestige_count_after: 1, trial_id: 1, prestiged_at: new Date("2026-02-10T00:00:00Z") },
        { prestige_count_after: 2, trial_id: 2, prestiged_at: new Date("2026-03-10T00:00:00Z") },
        { prestige_count_after: 3, trial_id: 3, prestiged_at: new Date("2026-04-10T00:00:00Z") },
        { prestige_count_after: 4, trial_id: 4, prestiged_at: new Date("2026-05-10T00:00:00Z") },
      ])
    );
    jest.spyOn(UserPrestigeHistory, "latestByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow>({
        prestige_count_after: 4,
        prestiged_at: new Date("2026-05-10T00:00:00Z"),
      })
    );
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Gg");

    const result = await PrestigeService.prestige("Uold", 5);

    expect(UserPrestigeHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        prestige_count_after: 5,
        trial_id: 5,
        blessing_id: 5,
        cycle_started_at: new Date("2026-05-10T00:00:00Z"),
      }),
      expect.anything()
    );
    const upsertArgs = jest.mocked(ChatUserData.upsert).mock.calls[0]?.[1];
    expect(upsertArgs?.prestige_count).toBe(5);
    expect(upsertArgs?.current_level).toBe(0);
    expect(upsertArgs?.current_exp).toBe(0);
    expect(upsertArgs?.awakened_at).toBeInstanceOf(Date);

    expect(broadcastQueue.pushEvent).toHaveBeenCalledTimes(2);
    expect(broadcastQueue.pushEvent).toHaveBeenNthCalledWith(
      1,
      "Gg",
      expect.objectContaining({ type: "prestige" })
    );
    expect(broadcastQueue.pushEvent).toHaveBeenNthCalledWith(
      2,
      "Gg",
      expect.objectContaining({
        type: "awakening",
        text: "TestUser 達成覺醒！",
        payload: { prestigeCount: 5 },
      })
    );
    expect(result.awakened).toBe(true);
  });

  it("claims FIFO earliest-passed trial when multiple passes are unused", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Udefer",
        prestige_count: 0,
        current_level: 100,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 1,
        slug: "language_gift",
        display_name: "語言天賦",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow[]>([
        { id: 1, trial_id: 1, ended_at: new Date("2026-03-01T00:00:00Z") },
        { id: 2, trial_id: 3, ended_at: new Date("2026-03-20T00:00:00Z") },
      ])
    );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    await PrestigeService.prestige("Udefer", 1);

    expect(UserPrestigeHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({ trial_id: 1 }),
      expect.anything()
    );
  });

  it("throws AWAKENED when prestige_count is 5", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uawake",
        prestige_count: 5,
        current_level: 100,
      })
    );
    await expect(PrestigeService.prestige("Uawake", 1)).rejects.toMatchObject({ code: "AWAKENED" });
  });

  it("throws NOT_LEVEL_100 when current_level < 100", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Ulow",
        prestige_count: 0,
        current_level: 99,
      })
    );

    await expect(PrestigeService.prestige("Ulow", 1)).rejects.toMatchObject({
      code: "NOT_LEVEL_100",
    });
  });

  it("throws INVALID_BLESSING for unknown blessingId", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 100,
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(undefined);
    await expect(PrestigeService.prestige("Uabc", 99)).rejects.toMatchObject({
      code: "INVALID_BLESSING",
    });
  });

  it("throws BLESSING_ALREADY_OWNED when user already has this blessing", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 2,
        current_level: 100,
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 1,
        slug: "language_gift",
        display_name: "語言天賦",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1, 4]);
    await expect(PrestigeService.prestige("Uabc", 1)).rejects.toMatchObject({
      code: "BLESSING_ALREADY_OWNED",
    });
  });

  it("throws NO_PASSED_TRIAL when no passed trials are unconsumed", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 1,
        current_level: 100,
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 2,
        slug: "swift_tongue",
        display_name: "迅雷語速",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1]);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(partial<UserPrestigeTrialRow[]>([{ id: 1, trial_id: 1 }]));
    jest
      .spyOn(UserPrestigeHistory, "listByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeHistoryRow[]>([{ trial_id: 1, prestige_count_after: 1 }])
      );
    await expect(PrestigeService.prestige("Uabc", 2)).rejects.toMatchObject({
      code: "NO_PASSED_TRIAL",
    });
  });

  it("uses UserPrestigeHistory.latestByUserId for cycle_started_at on subsequent prestiges", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 1,
        current_level: 100,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 2,
        slug: "swift_tongue",
        display_name: "迅雷語速",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1]);
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow[]>([
        { id: 1, trial_id: 1 },
        { id: 2, trial_id: 2 },
      ])
    );
    jest
      .spyOn(UserPrestigeHistory, "listByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeHistoryRow[]>([{ prestige_count_after: 1, trial_id: 1 }])
      );
    jest.spyOn(UserPrestigeHistory, "latestByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow>({
        prestige_count_after: 1,
        prestiged_at: new Date("2026-03-15T00:00:00Z"),
      })
    );
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();

    await PrestigeService.prestige("Uabc", 2);

    expect(UserPrestigeHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cycle_started_at: new Date("2026-03-15T00:00:00Z"),
      }),
      expect.anything()
    );
  });
});

describe("PrestigeService.getPrestigeStatus", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ChatExpUnit, "all").mockResolvedValue([{ unit_level: 100, total_exp: 130000 }]);
  });

  it("returns fresh-user shape when chat_user_data is missing", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(undefined);
    jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce(
      partial<PrestigeTrialRow[]>([
        { id: 1, slug: "departure", star: 1, display_name: "啟程", required_exp: 2000 },
        { id: 2, slug: "hardship", star: 2, display_name: "刻苦", required_exp: 3000 },
      ])
    );
    jest
      .spyOn(PrestigeBlessing, "all")
      .mockResolvedValueOnce(
        partial<PrestigeBlessingRow[]>([
          { id: 1, slug: "language_gift", display_name: "語言天賦", effect_meta: {} },
        ])
      );

    const status = await PrestigeService.getPrestigeStatus("Unew");

    expect(status.userId).toBe("Unew");
    expect(status.prestigeCount).toBe(0);
    expect(status.awakened).toBe(false);
    expect(status.currentLevel).toBe(0);
    expect(status.canPrestige).toBe(false);
    expect(status.activeTrial).toBeNull();
    expect(status.availableTrials).toHaveLength(2);
    expect(status.availableBlessings).toHaveLength(1);
    expect(status.ownedBlessings).toEqual([]);
    expect(status.ownedBlessingDetails).toEqual([]);
    expect(status.passedTrialIds).toEqual([]);
    expect(status.hasUnconsumedPassedTrial).toBe(false);
  });

  it("returns active trial with startedAt + expiresAt when an active trial exists", async () => {
    const startedAt = new Date("2026-04-01T00:00:00Z");
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uactive",
        prestige_count: 0,
        current_level: 40,
        current_exp: 4320,
        active_trial_id: 3,
        active_trial_started_at: startedAt,
        active_trial_exp_progress: 1100,
      })
    );
    jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce(
      partial<PrestigeTrialRow[]>([
        {
          id: 3,
          slug: "rhythm",
          star: 3,
          display_name: "律動",
          required_exp: 2500,
          duration_days: 60,
        },
      ])
    );
    jest.spyOn(PrestigeBlessing, "all").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);

    const status = await PrestigeService.getPrestigeStatus("Uactive");
    expect(status.activeTrial).toEqual({
      id: 3,
      slug: "rhythm",
      star: 3,
      displayName: "律動",
      description: null,
      requiredExp: 2500,
      restrictionMeta: null,
      rewardMeta: null,
      progress: 1100,
      startedAt,
      expiresAt: new Date(startedAt.getTime() + 60 * 86_400_000),
    });
  });

  it("excludes passed trials from availableTrials; excludes owned blessings from availableBlessings", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Upart",
        prestige_count: 2,
        current_level: 100,
        current_exp: 130000,
        active_trial_id: null,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce(
      partial<PrestigeTrialRow[]>([
        { id: 1, slug: "departure", star: 1, display_name: "啟程", required_exp: 2000 },
        { id: 2, slug: "hardship", star: 2, display_name: "刻苦", required_exp: 3000 },
        { id: 3, slug: "rhythm", star: 3, display_name: "律動", required_exp: 2500 },
      ])
    );
    jest.spyOn(PrestigeBlessing, "all").mockResolvedValueOnce(
      partial<PrestigeBlessingRow[]>([
        { id: 1, slug: "language_gift", display_name: "語言天賦", effect_meta: {} },
        { id: 4, slug: "whispering", display_name: "絮語之心", effect_meta: {} },
      ])
    );
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce(
      partial<UserPrestigeTrialRow[]>([
        { id: 10, trial_id: 1 },
        { id: 11, trial_id: 2 },
      ])
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1]);
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow[]>([
        { prestige_count_after: 1, trial_id: 1, blessing_id: 1 },
        { prestige_count_after: 2, trial_id: 2 },
      ])
    );

    const status = await PrestigeService.getPrestigeStatus("Upart");
    expect(status.levelCapExp).toBe(130000);
    expect(status.history).toEqual([
      expect.objectContaining({
        prestigeCount: 1,
        trialStar: 1,
        trialName: "啟程",
        blessingName: "語言天賦",
      }),
      expect.objectContaining({
        prestigeCount: 2,
        trialStar: 2,
        trialName: "刻苦",
        blessingName: null,
      }),
    ]);
    expect(status.availableTrials.map(t => t.id)).toEqual([3]);
    expect(status.availableBlessings.map(b => b.id)).toEqual([4]);
    expect(status.passedTrialIds).toEqual([1, 2]);
    expect(status.passedTrials).toEqual([
      { id: 1, star: 1, displayName: "啟程", passedAt: null },
      { id: 2, star: 2, displayName: "刻苦", passedAt: null },
    ]);
    expect(status.hasUnconsumedPassedTrial).toBe(false);
    expect(status.canPrestige).toBe(false);
  });

  it("canPrestige=true when Lv.100 + unconsumed passed trial + unused blessing", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uready",
        prestige_count: 0,
        current_level: 100,
        current_exp: 130000,
        active_trial_id: null,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest
      .spyOn(PrestigeTrial, "all")
      .mockResolvedValueOnce(
        partial<PrestigeTrialRow[]>([
          { id: 1, slug: "departure", star: 1, display_name: "啟程", required_exp: 2000 },
        ])
      );
    jest
      .spyOn(PrestigeBlessing, "all")
      .mockResolvedValueOnce(
        partial<PrestigeBlessingRow[]>([
          { id: 1, slug: "language_gift", display_name: "語言天賦", effect_meta: {} },
        ])
      );
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(partial<UserPrestigeTrialRow[]>([{ id: 10, trial_id: 1 }]));
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);

    const status = await PrestigeService.getPrestigeStatus("Uready");
    expect(status.canPrestige).toBe(true);
    expect(status.hasUnconsumedPassedTrial).toBe(true);
    expect(status.readyTrial).toEqual({ id: 1, star: 1, displayName: "啟程" });
  });

  describe("readyTrial", () => {
    const TRIALS = [
      { id: 1, slug: "departure", star: 1, display_name: "啟程", required_exp: 2000 },
      { id: 2, slug: "hardship", star: 2, display_name: "刻苦", required_exp: 3000 },
      { id: 3, slug: "rhythm", star: 3, display_name: "律動", required_exp: 2500 },
    ];

    function prime({ passed, consumed }: { passed: number[]; consumed: number[] }): void {
      jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
        partial<ChatUserDataRow>({
          user_id: "Uready",
          prestige_count: consumed.length,
          current_level: 60,
          current_exp: 9000,
        })
      );
      jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce(partial<PrestigeTrialRow[]>(TRIALS));
      jest.spyOn(PrestigeBlessing, "all").mockResolvedValueOnce([]);
      jest
        .spyOn(UserPrestigeTrial, "listPassedByUserId")
        .mockResolvedValueOnce(
          partial<UserPrestigeTrialRow[]>(passed.map(trial_id => ({ trial_id })))
        );
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
      jest
        .spyOn(UserPrestigeHistory, "listByUserId")
        .mockResolvedValueOnce(
          partial<UserPrestigeHistoryRow[]>(
            consumed.map((trial_id, i) => ({ trial_id, prestige_count_after: i + 1 }))
          )
        );
    }

    it("is the oldest passed trial no prestige has consumed yet", async () => {
      prime({ passed: [2, 1, 3], consumed: [2] });

      const status = await PrestigeService.getPrestigeStatus("Uready");

      expect(status.unconsumedTrialIds).toEqual([1, 3]);
      expect(status.readyTrial).toEqual({ id: 1, star: 1, displayName: "啟程" });
    });

    it("is null once every passed trial has been consumed", async () => {
      prime({ passed: [1, 2], consumed: [1, 2] });

      const status = await PrestigeService.getPrestigeStatus("Uready");

      expect(status.readyTrial).toBeNull();
      expect(status.hasUnconsumedPassedTrial).toBe(false);
    });

    it("is null when the passed trial is no longer in the trial list", async () => {
      prime({ passed: [99], consumed: [] });

      const status = await PrestigeService.getPrestigeStatus("Uready");

      expect(status.readyTrial).toBeNull();
    });
  });

  describe("level progress", () => {
    function prime(row: Partial<ChatUserDataRow> | undefined): void {
      jest.mocked(ChatExpUnit.all).mockResolvedValue([
        { unit_level: 40, total_exp: 4160 },
        { unit_level: 41, total_exp: 4370 },
        { unit_level: 100, total_exp: 130000 },
      ]);
      jest
        .spyOn(ChatUserData, "findByUserId")
        .mockResolvedValueOnce(row && partial<ChatUserDataRow>(row));
      jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce([]);
      jest.spyOn(PrestigeBlessing, "all").mockResolvedValueOnce([]);
      // A player with no chat row has nothing else to read; queue nothing that would leak.
      if (!row) return;
      jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);
      jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
      jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    }

    it("places current_exp between the current and the next level's thresholds", async () => {
      prime({ user_id: "Ulv", prestige_count: 1, current_level: 40, current_exp: 4265 });

      const status = await PrestigeService.getPrestigeStatus("Ulv");

      expect(status.levelExpStart).toBe(4160);
      expect(status.levelExpEnd).toBe(4370);
      expect(status.levelProgress).toEqual({ current: 105, needed: 210, percent: 50 });
    });

    it("has no next level at the cap", async () => {
      prime({ user_id: "Ulv", prestige_count: 1, current_level: 100, current_exp: 130000 });

      const status = await PrestigeService.getPrestigeStatus("Ulv");

      expect(status.levelExpStart).toBe(130000);
      expect(status.levelExpEnd).toBeNull();
      expect(status.levelProgress).toEqual({ current: 0, needed: 0, percent: 0 });
    });

    it("is all zero for a player with no chat row", async () => {
      prime(undefined);

      const status = await PrestigeService.getPrestigeStatus("Unew");

      expect(status.levelProgress).toEqual({ current: 0, needed: 0, percent: 0 });
      expect(status.readyTrial).toBeNull();
    });
  });

  it("awakened=true when prestige_count === 5, canPrestige=false", async () => {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uawake",
        prestige_count: 5,
        current_level: 30,
        current_exp: 2430,
        awakened_at: new Date("2026-06-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeTrial, "all").mockResolvedValueOnce([]);
    jest.spyOn(PrestigeBlessing, "all").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeTrial, "listPassedByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);

    const status = await PrestigeService.getPrestigeStatus("Uawake");
    expect(status.awakened).toBe(true);
    expect(status.canPrestige).toBe(false);
    expect(status.prestigeCount).toBe(5);
  });
});

// --- M5 achievement integration ---

describe("PrestigeService.evaluateBuildAchievementKeys", () => {
  const fn = PrestigeService.evaluateBuildAchievementKeys;

  it("returns breeze + torrent + solitude for {1,2,3,4,5}", () => {
    expect(fn([1, 2, 3, 4, 5]).sort()).toEqual(
      ["blessing_breeze", "blessing_solitude", "blessing_torrent"].sort()
    );
  });

  it("returns breeze + temperature for {1,2,3,6,7}", () => {
    expect(fn([1, 2, 3, 6, 7]).sort()).toEqual(["blessing_breeze", "blessing_temperature"].sort());
  });

  it("returns torrent + temperature for {4,5,6,7}", () => {
    expect(fn([4, 5, 6, 7]).sort()).toEqual(["blessing_temperature", "blessing_torrent"].sort());
  });

  it("returns torrent + solitude for {1,2,4,5,7} (no blessing 6)", () => {
    expect(fn([1, 2, 4, 5, 7]).sort()).toEqual(["blessing_solitude", "blessing_torrent"].sort());
  });

  it("returns empty for a build with no combos", () => {
    // {1,2,6}: has 6 (so no solitude), no 3, no 5, no 7 → no combos
    expect(fn([1, 2, 6])).toEqual([]);
  });

  it("returns solitude for an otherwise empty set", () => {
    expect(fn([])).toEqual(["blessing_solitude"]);
  });
});

describe("PrestigeService.checkTrialCompletion — achievement trigger", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  function arrangePass(
    trialOverrides: Partial<PrestigeTrialRow> & Pick<PrestigeTrialRow, "id" | "required_exp">
  ): void {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        active_trial_id: trialOverrides.id,
        active_trial_exp_progress: trialOverrides.required_exp,
      })
    );
    jest
      .spyOn(PrestigeTrial, "findById")
      .mockResolvedValueOnce(partial<PrestigeTrialRow>(trialOverrides));
    jest
      .spyOn(UserPrestigeTrial, "findActiveByUserId")
      .mockResolvedValueOnce(partial<UserPrestigeTrialRow>({ id: 1, status: "active" }));
    jest.spyOn(UserPrestigeTrial, "update").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
  }

  it("★1 departure trigger prestige_departure achievement", async () => {
    arrangePass({
      id: 1,
      slug: "departure",
      star: 1,
      required_exp: 2000,
      reward_meta: { type: "trigger_achievement", achievement_slug: "prestige_departure" },
    });
    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValueOnce(partial<UnlockByKeyResult>({ unlocked: true }));

    await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(unlockSpy).toHaveBeenCalledWith("Uabc", "prestige_departure");
  });

  it("★5 awakening trigger prestige_awakening achievement", async () => {
    arrangePass({
      id: 5,
      slug: "awakening",
      star: 5,
      required_exp: 5000,
      reward_meta: {
        type: "permanent_xp_multiplier",
        value: 0.15,
        achievement_slug: "prestige_awakening",
      },
    });
    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValueOnce(partial<UnlockByKeyResult>({ unlocked: true }));

    await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(unlockSpy).toHaveBeenCalledWith("Uabc", "prestige_awakening");
  });

  it("does not call unlockByKey when reward_meta has no achievement_slug (★2/★3/★4)", async () => {
    arrangePass({
      id: 2,
      slug: "hardship",
      star: 2,
      required_exp: 3000,
      reward_meta: { type: "permanent_xp_multiplier", value: 0.1 },
    });
    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValue(partial<UnlockByKeyResult>({}));

    await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(unlockSpy).not.toHaveBeenCalled();
  });

  it("returns completed:true even when unlockByKey rejects (errors swallowed downstream)", async () => {
    arrangePass({
      id: 1,
      slug: "departure",
      star: 1,
      required_exp: 2000,
      reward_meta: { type: "trigger_achievement", achievement_slug: "prestige_departure" },
    });
    // unlockByKey itself never throws (it catches internally), so we just
    // assert trial-pass state commits regardless of award outcome.
    jest.spyOn(AchievementEngineService, "unlockByKey").mockResolvedValueOnce({
      unlocked: false,
      reason: "error",
    });

    const result = await PrestigeService.checkTrialCompletion("Uabc", "Gg");

    expect(result).toEqual({ completed: true, trialId: 1, trialStar: 1 });
  });
});

describe("PrestigeService.prestige — awakening build-combo trigger", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
  });

  function arrangeAwakeningWith(ownedBlessingIds: number[], chosenBlessingId: number): void {
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uold",
        prestige_count: 4,
        current_level: 100,
        current_exp: 130000,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: chosenBlessingId,
        slug: "test",
        display_name: "test",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce(ownedBlessingIds);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([
          { id: 14, trial_id: 5, ended_at: new Date("2026-06-01T00:00:00Z") },
        ])
      );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeHistory, "latestByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow>({
        prestige_count_after: 4,
        prestiged_at: new Date("2026-05-10T00:00:00Z"),
      })
    );
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Gg");
  }

  it("unlocks breeze + torrent + solitude when awakening with build {1,2,3,4,5}", async () => {
    arrangeAwakeningWith([1, 2, 3, 4], 5);
    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValue(partial<UnlockByKeyResult>({}));

    await PrestigeService.prestige("Uold", 5);

    const calledKeys = unlockSpy.mock.calls.map(c => c[1]);
    expect(calledKeys.sort()).toEqual(
      ["blessing_breeze", "blessing_solitude", "blessing_torrent"].sort()
    );
  });

  it("unlocks temperature when awakening with build containing both 6 and 7", async () => {
    arrangeAwakeningWith([1, 2, 3, 6], 7);
    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValue(partial<UnlockByKeyResult>({}));

    await PrestigeService.prestige("Uold", 7);

    const calledKeys = unlockSpy.mock.calls.map(c => c[1]);
    expect(calledKeys).toContain("blessing_breeze");
    expect(calledKeys).toContain("blessing_temperature");
    expect(calledKeys).not.toContain("blessing_solitude");
  });

  it("does not evaluate build combos on non-awakening prestige (4th call = count 3 → 4)", async () => {
    // Override the awakening fixture: prestige_count=3 → 4 (not awakening)
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Umid",
        prestige_count: 3,
        current_level: 100,
        current_exp: 130000,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })
    );
    jest.spyOn(PrestigeBlessing, "findById").mockResolvedValueOnce(
      partial<PrestigeBlessingRow>({
        id: 4,
        slug: "whispering",
        display_name: "絮語之心",
      })
    );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([1, 2, 3]);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([
          { id: 13, trial_id: 4, ended_at: new Date("2026-05-01T00:00:00Z") },
        ])
      );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserPrestigeHistory, "latestByUserId").mockResolvedValueOnce(
      partial<UserPrestigeHistoryRow>({
        prestige_count_after: 3,
        prestiged_at: new Date("2026-04-10T00:00:00Z"),
      })
    );
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
    redis.get.mockResolvedValueOnce("Gg");

    const unlockSpy = jest
      .spyOn(AchievementEngineService, "unlockByKey")
      .mockResolvedValue(partial<UnlockByKeyResult>({}));

    const result = await PrestigeService.prestige("Umid", 4);

    expect(result.awakened).toBe(false);
    expect(unlockSpy).not.toHaveBeenCalled();
  });
});

describe("PrestigeService.prestige — one transaction", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
    jest.spyOn(broadcastQueue, "pushEvent").mockResolvedValue(true);
    jest.spyOn(ChatUserData, "findByUserId").mockResolvedValueOnce(
      partial<ChatUserDataRow>({
        user_id: "Uabc",
        prestige_count: 0,
        current_level: 100,
        current_exp: 130000,
        active_trial_id: null,
        created_at: new Date("2026-04-01T00:00:00Z"),
      })
    );
    jest
      .spyOn(PrestigeBlessing, "findById")
      .mockResolvedValueOnce(
        partial<PrestigeBlessingRow>({ id: 1, slug: "language_gift", display_name: "語言天賦" })
      );
    jest.spyOn(UserBlessing, "listBlessingIdsByUserId").mockResolvedValueOnce([]);
    jest
      .spyOn(UserPrestigeTrial, "listPassedByUserId")
      .mockResolvedValueOnce(
        partial<UserPrestigeTrialRow[]>([
          { id: 1, trial_id: 1, status: "passed", ended_at: new Date("2026-05-01T00:00:00Z") },
        ])
      );
    jest.spyOn(UserPrestigeHistory, "listByUserId").mockResolvedValueOnce([]);
    jest.spyOn(UserBlessing, "create").mockResolvedValueOnce();
    jest.spyOn(ChatUserData, "upsert").mockResolvedValueOnce();
  });

  it("locks the player's row and makes every write in the transaction that read it", async () => {
    jest.spyOn(UserPrestigeHistory, "create").mockResolvedValueOnce();

    await PrestigeService.prestige("Uabc", 1);

    expect(mysql.transaction).toHaveBeenCalled();
    const trx = jest.mocked(ChatUserData.findByUserId).mock.calls[0]?.[1];
    expect(trx).toBeDefined();
    expect(jest.mocked(UserPrestigeTrial.listPassedByUserId).mock.calls[0]?.[1]).toBe(trx);
    expect(jest.mocked(UserPrestigeHistory.listByUserId).mock.calls[0]?.[1]).toBe(trx);
    expect(jest.mocked(UserBlessing.create).mock.calls[0]?.[1]).toBe(trx);
    expect(jest.mocked(UserPrestigeHistory.create).mock.calls[0]?.[1]).toBe(trx);
    expect(jest.mocked(ChatUserData.upsert).mock.calls[0]?.[2]).toBe(trx);
  });

  it("fails the transaction, and announces nothing, when a write after the blessing fails", async () => {
    jest.spyOn(UserPrestigeHistory, "create").mockRejectedValueOnce(new Error("history failed"));

    await expect(PrestigeService.prestige("Uabc", 1)).rejects.toThrow("history failed");

    await expect(jest.mocked(mysql.transaction).mock.results[0]?.value).rejects.toThrow(
      "history failed"
    );
    expect(ChatUserData.upsert).not.toHaveBeenCalled();
    expect(chatUserState.invalidate).not.toHaveBeenCalled();
    expect(broadcastQueue.pushEvent).not.toHaveBeenCalled();
  });
});
