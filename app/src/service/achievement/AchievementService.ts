import * as AchievementModel from "../../model/achievement/Achievement";
import type { AchievementWithCategory } from "../../model/achievement/Achievement";
import * as UserAchievementModel from "../../model/achievement/UserAchievement";
import * as UserModel from "../../model/user/User";
import * as UserTitleModel from "../../model/achievement/UserTitle";
import type { OwnedTitle } from "../../model/achievement/UserTitle";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { toPublicList, type PublicView } from "./achievementPublicView";

const RANKING_CACHE_TTL = 60 * 60;

/** 公開列表：condition / notify_* 等內部欄位不得外流（玩家會挖 API） */
export async function listPublic(): Promise<PublicView<AchievementWithCategory>[]> {
  return toPublicList(await AchievementModel.allWithCategories());
}

/** The ten players with the most unlocks: { cnt, displayName, pictureUrl }, cached for an hour. */
export async function getRanking(): Promise<unknown> {
  const cached = await redis.get(redisKeys.achievementRanking);
  if (cached !== null && cached !== "") {
    const ranking: unknown = JSON.parse(cached);
    return ranking;
  }

  const rankData = await UserAchievementModel.getUnlockRank({ limit: 10 });
  // 一次查 user 表拿名字＋頭像，不再逐列打 LINE profile
  const profiles = await UserModel.getProfiles(rankData.map(data => data.user_id));
  const result = rankData.map((data, index) => {
    const profile = profiles.get(data.user_id);
    // 公開 API 不回 LINE userId
    return {
      cnt: data.cnt,
      displayName: profile?.displayName ?? `未知${String(index + 1)}`,
      pictureUrl: profile?.pictureUrl ?? null,
    };
  });
  void redis.set(redisKeys.achievementRanking, JSON.stringify(result), {
    expiration: { type: "EX", value: RANKING_CACHE_TTL },
  });
  return result;
}

export async function listTitles(userId: string): Promise<OwnedTitle[]> {
  return await UserTitleModel.findByUser(userId);
}
