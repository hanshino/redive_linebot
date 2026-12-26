import { lookUpPlayer } from "../user/ProfileService";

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

const DEFAULT_TEMPLATE_WITH_REWARD = "🎉 {user} 解鎖成就「{icon} {name}」！獲得 {reward} 顆女神石";
const DEFAULT_TEMPLATE_NO_REWARD = "🎉 {user} 解鎖成就「{icon} {name}」！";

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
  const { displayName } = await lookUpPlayer(userId, groupId);
  return toNotify.map(achievement => renderTemplate(achievement, displayName));
}
