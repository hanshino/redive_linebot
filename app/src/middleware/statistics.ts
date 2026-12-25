import * as AchievementEngine from "../service/achievement/AchievementEngine";
import type { EventContext } from "../service/achievement/AchievementEngine";
import { unlockTexts, type UnlockedAchievement } from "../service/achievement/achievementNotifier";
import { io } from "../util/connection";
import { DefaultLogger } from "../util/Logger";
import { redis } from "../util/redis";
import { redisKeys } from "../util/redisKeys";

interface EventSource {
  type: string;
  userId?: string;
  groupId?: string;
  groupUrl?: string | undefined;
}

interface RawEvent {
  source: EventSource;
}

/** What this middleware uses of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    text?: string | null;
    source: EventSource;
    message: { mention?: { mentionees?: ({ userId?: string } | null)[] } } | null;
    rawEvent: RawEvent;
    _rawEvent: RawEvent;
  };
  state: {
    groupDatas: { pictureUrl?: string };
    userDatas: Partial<Record<string, object>>;
  };
  replyText: (message: string) => unknown;
}

const MessageIO = io.of("/admin/messages");

const COMMAND_PREFIX_RE = /^[/#.]\p{L}/u;

// 成就評估在 background 跑，避免主回應被 DB 工作擋住。
// Trade-off: 當指令訊息同時解鎖成就時，成就通知會與主回應搶同一個 reply token；
// 這時通知會丟失，但主回應一定能送出（我們接受失去通知，不接受失去主回應）。
export function statistics(context: BotContext, props: { next?: unknown }): unknown {
  eventFire(context);
  runBackground(context).catch((err: unknown) => {
    DefaultLogger.error("statistics background error:", err);
  });
  return props.next;
}

async function runBackground(context: BotContext): Promise<void> {
  await redis.lPush(redisKeys.eventQueue, JSON.stringify(context.event.rawEvent));
  if (!context.event.isText) return;

  const { userId, groupId } = context.event.source;
  if (userId === undefined || userId === "") return;

  const mentionedUserIds = (context.event.message?.mention?.mentionees ?? [])
    .map(mentionee => mentionee?.userId)
    .filter((id): id is string => id !== undefined && id !== "");
  const text = context.event.text ?? "";

  const unlocksByUser = new Map<string, UnlockedAchievement[]>();
  // Never rejects: the engine logs a failed evaluation and unlocks nothing.
  const evaluate = async (id: string, type: string, details: EventContext): Promise<void> => {
    const unlocks = unlocksByUser.get(id) ?? [];
    unlocksByUser.set(id, unlocks);
    const { unlocked } = await AchievementEngine.evaluate(id, type, details);
    unlocks.push(...unlocked);
  };

  const evaluations = [evaluate(userId, "chat_message", { groupId, text, feature: "chat" })];
  if (COMMAND_PREFIX_RE.test(text)) {
    evaluations.push(evaluate(userId, "command_use", {}));
  }
  if (mentionedUserIds.length > 0) {
    evaluations.push(evaluate(userId, "mention_keyword", { mentionedUserIds, text }));
    for (const mentioneeId of mentionedUserIds) {
      evaluations.push(
        evaluate(mentioneeId, "received_mention", { mentionedByUserId: userId, text, groupId })
      );
    }
  }

  await Promise.all(evaluations);
  for (const [id, unlocked] of unlocksByUser) {
    if (unlocked.length > 0) await notifyUnlocks(context, id, unlocked);
  }
}

// Never throws: one player's failed announcement must not stop the next player's.
async function notifyUnlocks(
  context: BotContext,
  userId: string,
  unlocked: readonly UnlockedAchievement[]
): Promise<void> {
  try {
    const texts = await unlockTexts(userId, unlocked, context.event.source.groupId);
    for (const message of texts) await context.replyText(message);
  } catch (err) {
    DefaultLogger.error("achievementNotifier.notifyUnlocks error:", err);
  }
}

/** Completes the event source with the cached group and player, and shows it to the admins. */
function eventFire(context: BotContext): void {
  const { groupDatas, userDatas } = context.state;
  const event = context.event._rawEvent;

  if (event.source.type === "group") {
    event.source = { ...event.source, ...groupDatas, groupUrl: groupDatas.pictureUrl };
  }

  event.source = { ...event.source, ...userDatas[String(event.source.userId)] };

  MessageIO.emit("newEvent", event);
}
