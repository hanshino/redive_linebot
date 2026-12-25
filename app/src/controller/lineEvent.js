const { router, route, line } = require("../lib/bot");
const CustomerOrderService = require("../service/CustomerOrderService");
const GroupConfigService = require("../service/GroupConfigService");
const { showHelp } = require("./application/HelpController");
const lineAPI = require("../lib/line");
const { assemble } = require("../templates/common");
const { getClient } = require("../lib/bot");
const LineClient = getClient("line");

module.exports = (context, props) => {
  return router([
    line.follow(HandleFollow),
    line.unfollow(HandleUnfollow),
    line.join(HandleJoin),
    line.leave(HandleLeave),
    line.memberJoined(HandleMemberJoined),
    line.memberLeft(HandleMemberLeft),
    route("*", props.next),
  ]);
};

async function HandleMemberJoined(context) {
  const { type, groupId } = context.event.source;
  const { userId } = context.event._rawEvent.joined.members[0];
  if (type !== "group") return;

  const WelcomeMessage = await GroupConfigService.getWelcomeMessage(groupId);
  if (WelcomeMessage === "") return;

  const { displayName } = await LineClient.getGroupMemberProfile(groupId, userId);
  const { groupName } = await lineAPI.getGroupSummary(groupId);

  context.replyText(
    assemble(
      {
        username: displayName,
        groupname: groupName,
      },
      WelcomeMessage
    )
  );
}

function HandleMemberLeft() {
  // nothing to do
}

async function HandleFollow(context) {
  context.replyText(`感謝加我好友，先為您提供以下功能`);
  await showHelp(context);
}

async function HandleJoin(context) {
  if (context.event.source.type === "room") {
    await showHelp(context);
    return;
  }

  context.replyText("感謝邀請我至群組，群組初始化開始...");

  const [summary, countData] = await Promise.all([
    lineAPI.getGroupSummary(context.event.source.groupId),
    lineAPI.getGroupCount(context.event.source.groupId),
  ]);

  context.replyText(
    `已設置好群組資訊：\n群組名稱：${summary.groupName}\n群組人數：${countData.count}`
  );

  context.replyText("如需觀看使用說明，請輸入：#使用說明");
}

function HandleUnfollow(context) {
  // 進行自訂指令刪除
  CustomerOrderService.orderShutdown(context.event.source.userId);
}

function HandleLeave(context) {
  // 進行自訂指令刪除
  CustomerOrderService.orderShutdown(context.event.source.groupId || context.event.source.roomId);
}
