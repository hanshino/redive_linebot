import * as GroupSpeakerService from "../service/group/GroupSpeakerService";
import { DefaultLogger } from "../util/Logger";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: { source: { type: string; groupId?: string; userId?: string } };
}

/** 記錄群組最近的發話者，供「誰的問題」抽選 */
export async function recordLatestGroupUser(
  context: BotContext,
  { next }: { next?: unknown }
): Promise<unknown> {
  const { type, groupId, userId = "" } = context.event.source;
  if (type !== "group" || groupId === undefined || userId === "") return next;
  try {
    await GroupSpeakerService.recordSpeaker(groupId, userId);
  } catch (e) {
    DefaultLogger.error("recordLatestGroupUser zAdd failed", e);
  }
  return next;
}
