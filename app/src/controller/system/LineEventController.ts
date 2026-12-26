import { getClient, line, route, router, type BotAction, type LineContext } from "../../lib/bot";
import * as lineAPI from "../../lib/line";
import * as CustomerOrderService from "../../service/command/CustomerOrderService";
import * as GroupConfigService from "../../service/group/GroupConfigService";
import { assemble } from "../../templates/common";
import { DefaultLogger } from "../../util/Logger";
import { fieldsOf } from "../../util/requestBody";
import { showHelp } from "../command/HelpController";
import { tracked } from "../command/tracked";

const lineClient = getClient("line");

/** 加好友、進出群組等事件；其餘事件交給下一個 middleware */
export function lineEvent(
  _context: LineContext,
  props: { next: BotAction }
): ReturnType<typeof router> {
  return router([
    line.follow(tracked("bot_follow", handleFollow)),
    line.unfollow(tracked("bot_unfollow", handleUnfollow)),
    line.join(tracked("bot_join", handleJoin)),
    line.leave(tracked("bot_leave", handleLeave)),
    line.memberJoined(handleMemberJoined),
    line.memberLeft(handleMemberLeft),
    route("*", props.next),
  ]);
}

async function handleMemberJoined(context: LineContext): Promise<void> {
  const { source, memberJoined } = context.event;
  const [member] = memberJoined?.members ?? [];
  if (source?.type !== "group" || !member) return;
  const { groupId } = source;

  const welcomeMessage = await GroupConfigService.getWelcomeMessage(groupId);
  if (welcomeMessage === "") return;

  const { displayName } = await lineClient.getGroupMemberProfile(groupId, member.userId);
  const { groupName } = fieldsOf(await lineAPI.getGroupSummary(groupId));

  await context.replyText(
    assemble({ username: displayName, groupname: groupName }, welcomeMessage)
  );
}

function handleMemberLeft(): void {
  // nothing to do
}

async function handleFollow(context: LineContext): Promise<void> {
  await context.replyText("感謝加我好友，先為您提供以下功能");
  await showHelp(context);
}

async function handleJoin(context: LineContext): Promise<void> {
  const { source } = context.event;
  if (source?.type === "room") {
    await showHelp(context);
    return;
  }
  if (source?.type !== "group") return;

  await context.replyText("感謝邀請我至群組，群組初始化開始...");

  const [summary, countData] = await Promise.all([
    lineAPI.getGroupSummary(source.groupId),
    lineAPI.getGroupCount(source.groupId),
  ]);

  const groupName = String(fieldsOf(summary)["groupName"]);
  const count = String(fieldsOf(countData)["count"]);
  await context.replyText(`已設置好群組資訊：\n群組名稱：${groupName}\n群組人數：${count}`);

  await context.replyText("如需觀看使用說明，請輸入：#使用說明");
}

function handleUnfollow(context: LineContext): void {
  const { source } = context.event;
  if (source?.type === "user") disableOrders(source.userId);
}

function handleLeave(context: LineContext): void {
  const { source } = context.event;
  if (source?.type === "group") disableOrders(source.groupId);
  if (source?.type === "room") disableOrders(source.roomId);
}

/** 進行自訂指令刪除 */
function disableOrders(sourceId: string): void {
  CustomerOrderService.orderShutdown(sourceId).catch((error: unknown) => {
    DefaultLogger.error("[line-event] disabling custom orders failed", error);
  });
}
