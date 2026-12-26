// Controller for the chat word-cloud feature (M5): the in-chat LINE commands.
//
//   /我的文字雲 [7]  個人排行條（預設 30 天，給 7 切近 7 天）
//   /群組話題  [7]   群組聚合排行條（限群組使用）
//
// Reads topic_daily via service/topic/query and replies a 排行條 giga bubble
// (templates/topic/TopicCloud). See the concept doc's 對外體驗 section.

import * as query from "../../service/topic/query";
import * as TopicCloudTemplate from "../../templates/topic/TopicCloud";
import { command } from "../command/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { type: string; userId: string; groupId?: string } };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

interface CommandProps {
  match?: { groups?: { days?: string } };
}

const DEFAULT_DAYS = 30;
const SHORT_DAYS = 7;

// 群組話題 is group-only, enforced inside showGroupTopics (so a 1:1 chat still
// gets a helpful reply), hence it lives in the same router rather than a
// separately type-gated one.
export const router = [
  command("group_topics", /^[/#.]群組話題(\s*(?<days>\d+))?$/, showGroupTopics),
];

export const playerRouter = [
  command("my_word_cloud", /^[/#.]我的文字雲(\s*(?<days>\d+))?$/, showMyWordCloud),
];

// "7" -> 7 天，其餘（含未填）-> 30 天。
function resolveDays(props: CommandProps): number {
  return Number(props.match?.groups?.days) === SHORT_DAYS ? SHORT_DAYS : DEFAULT_DAYS;
}

function periodLabel(days: number): string {
  return `近 ${String(days)} 天`;
}

/** /我的文字雲：個人近 N 天高頻用字。群組內查只看本群；私聊則跨群聚合。 */
async function showMyWordCloud(context: BotContext, props: CommandProps): Promise<unknown> {
  const { userId, type, groupId } = context.event.source;
  const days = resolveDays(props);

  const rows = await query.topUserKeywords(userId, {
    groupId: type === "group" && groupId !== undefined ? groupId : null,
    days,
  });

  if (rows.length === 0) {
    return await context.replyText(TopicCloudTemplate.generateNoDataText());
  }

  const bubble = TopicCloudTemplate.generateWordCloudFlex({
    rows,
    title: "📊 我的文字雲",
    period: periodLabel(days),
  });
  return await context.replyFlex("我的文字雲", bubble);
}

/** /群組話題：群組近 N 天聚合高頻用字（不掛人名）。限群組使用。 */
async function showGroupTopics(context: BotContext, props: CommandProps): Promise<unknown> {
  const { type, groupId } = context.event.source;
  if (type !== "group" || groupId === undefined) {
    return await context.replyText("這個指令請在群組裡使用喔～");
  }

  const days = resolveDays(props);
  const rows = await query.topGroupKeywords(groupId, { days });

  if (rows.length === 0) {
    return await context.replyText(TopicCloudTemplate.generateNoDataText());
  }

  const bubble = TopicCloudTemplate.generateWordCloudFlex({
    rows,
    title: "📊 群組話題",
    period: periodLabel(days),
  });
  return await context.replyFlex("群組話題", bubble);
}

export const _internal = { showMyWordCloud, showGroupTopics, resolveDays };
