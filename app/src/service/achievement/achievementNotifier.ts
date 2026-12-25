import { getClient } from "../../lib/bot";
import * as lineUtil from "../../lib/line";
import * as UserModel from "../../model/user/User";
import { DefaultLogger } from "../../util/Logger";

/** What an unlock message is made from. */
export interface NotifiableAchievement {
  name: string;
  icon: string;
  reward_stones: number;
  notify_message: string | null;
}

/** An unlocked achievement, which may or may not ask to be announced. */
export interface UnlockedAchievement extends NotifiableAchievement {
  notify_on_unlock: number | boolean;
}

interface UserProfileClient {
  getUserProfile: (userId: string) => Promise<unknown>;
}

const lineClient: unknown = getClient("line");

const DEFAULT_TEMPLATE_WITH_REWARD = "🎉 {user} 解鎖成就「{icon} {name}」！獲得 {reward} 顆女神石";
const DEFAULT_TEMPLATE_NO_REWARD = "🎉 {user} 解鎖成就「{icon} {name}」！";
const FALLBACK_NAME = "玩家";

/**
 * DB covers senders populated by setProfile middleware. Mentionees (sister
 * achievements) often have no user row yet — fall back to LINE profile APIs
 * so {user} renders with the real display name instead of "玩家".
 */
export async function getDisplayName(userId: string, groupId?: string): Promise<string> {
  const lookups: (() => Promise<unknown>)[] = [
    () => UserModel.getProfile(userId),
    async () =>
      groupId === undefined || groupId === ""
        ? null
        : await lineUtil.getGroupMemberProfile(groupId, userId),
    async () => {
      if (!canLookUpUsers(lineClient)) throw new TypeError("The LINE client has no user lookup");
      return await lineClient.getUserProfile(userId);
    },
  ];
  for (const lookup of lookups) {
    const name = displayNameOf(await lookup().catch(() => null));
    if (name !== null) return name;
  }
  DefaultLogger.warn(`achievementNotifier: no display name for ${userId}, falling back to 玩家`);
  return FALLBACK_NAME;
}

function canLookUpUsers(client: unknown): client is UserProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getUserProfile" in client &&
    typeof client.getUserProfile === "function"
  );
}

function displayNameOf(profile: unknown): string | null {
  if (typeof profile !== "object" || profile === null || !("displayName" in profile)) return null;
  const { displayName } = profile;
  return typeof displayName === "string" && displayName !== "" ? displayName : null;
}

export function renderTemplate(achievement: NotifiableAchievement, userName: string): string {
  const { notify_message: custom, reward_stones: reward } = achievement;
  const fallback = reward > 0 ? DEFAULT_TEMPLATE_WITH_REWARD : DEFAULT_TEMPLATE_NO_REWARD;
  const template = custom === null || custom === "" ? fallback : custom;
  return template
    .replace(/\{user\}/g, userName)
    .replace(/\{name\}/g, achievement.name)
    .replace(/\{icon\}/g, achievement.icon)
    .replace(/\{reward\}/g, String(reward));
}

/**
 * The messages that announce what `userId` just unlocked, one per achievement that asks for it.
 * The caller, which holds the bot context, sends them.
 */
export async function unlockTexts(
  userId: string,
  achievements: readonly UnlockedAchievement[] | null | undefined,
  groupId?: string
): Promise<string[]> {
  const toNotify = (achievements ?? []).filter(({ notify_on_unlock }) => Boolean(notify_on_unlock));
  if (toNotify.length === 0) return [];
  const userName = await getDisplayName(userId, groupId);
  return toNotify.map(achievement => renderTemplate(achievement, userName));
}
