import {
  unlockTexts,
  type UnlockedAchievement,
} from "../../service/achievement/achievementNotifier";
import { DefaultLogger } from "../../util/Logger";

/** What announcing an unlock uses of the bot context. */
interface BotContext {
  event?: { source?: { groupId?: string } };
  replyText: (message: string) => unknown;
}

/** Announces what `userId` just unlocked in the chat it happened in. Never throws. */
export async function notifyUnlocks(
  context: BotContext,
  userId: string,
  achievements: readonly UnlockedAchievement[] | null | undefined
): Promise<void> {
  try {
    const texts = await unlockTexts(userId, achievements, context.event?.source?.groupId);
    for (const text of texts) await context.replyText(text);
  } catch (err) {
    DefaultLogger.error("achievementNotifier.notifyUnlocks error:", err);
  }
}
