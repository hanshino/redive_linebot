import * as ChatUserData from "../model/application/ChatUserData";
import * as UserBlessing from "../model/application/UserBlessing";
import * as UserModel from "../model/application/UserModel";
import { evaluateBuildAchievementKeys, PRESTIGE_CAP } from "./PrestigeService";

const RANKING_LIMIT = 10;
const MIN_SOLITUDE_BLESSINGS = 3;

export interface ChatLevelRank {
  rank: number;
  level: number;
  experience: number;
  prestigeCount: number;
  awakened: boolean;
  blessingIds: number[];
  buildTag: string | null;
  displayName: string;
  pictureUrl: string | null;
}

/**
 * The one build shown for a player: breeze > torrent > temperature > solitude.
 *
 * evaluateBuildAchievementKeys emits "blessing_solitude" for anyone without blessing 6, including
 * players with no blessings at all, so solitude is only shown from three blessings on. That
 * minimum is for display only.
 */
function resolveBuildTag(blessingIds: readonly number[]): string | null {
  const keys = evaluateBuildAchievementKeys(blessingIds);
  for (const build of ["breeze", "torrent", "temperature"]) {
    if (keys.includes(`blessing_${build}`)) return build;
  }
  return keys.includes("blessing_solitude") && blessingIds.length >= MIN_SOLITUDE_BLESSINGS
    ? "solitude"
    : null;
}

/** The global top 10, across all groups. A group's own ranking is its speak-rank. */
export async function getRankings(): Promise<ChatLevelRank[]> {
  const rows = await ChatUserData.listTopRanked(RANKING_LIMIT);
  if (rows.length === 0) return [];

  const userIds = rows.map(row => row.user_id);
  const blessingsByUser = new Map<string, number[]>(userIds.map(userId => [userId, []]));
  for (const { user_id, blessing_id } of await UserBlessing.listByUserIds(userIds)) {
    blessingsByUser.get(user_id)?.push(blessing_id);
  }
  // Names come from the user table in one query, never from LINE.
  const profiles = await UserModel.getProfiles(userIds);

  return rows.map((row, index) => {
    const rank = index + 1;
    const profile = profiles.get(row.user_id);
    const name = profile?.displayName ?? "";
    const blessingIds = blessingsByUser.get(row.user_id) ?? [];
    return {
      rank,
      level: row.current_level,
      experience: row.current_exp,
      prestigeCount: row.prestige_count,
      awakened: row.prestige_count >= PRESTIGE_CAP,
      blessingIds,
      buildTag: resolveBuildTag(blessingIds),
      displayName: name === "" ? `未知${String(rank)}` : name,
      pictureUrl: profile?.pictureUrl ?? null,
    };
  });
}
