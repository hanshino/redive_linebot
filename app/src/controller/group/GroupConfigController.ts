import * as GroupConfigService from "../../service/group/GroupConfigService";
import type { GroupSender } from "../../service/group/GroupConfigService";

/** What this command uses of the bot context. */
interface BotContext {
  event: {
    source: { type: "group"; groupId: string } | { type: "user" } | { type: "room" };
  };
  state: { sender?: GroupSender | null };
  replyText: (message: string, options?: { sender: GroupSender }) => unknown;
}

interface SenderMatch {
  match: { groups: { param1?: string; param2?: string } };
}

const MAX_SENDER_NAME = 20;

const isPicture = (url: string): boolean => /^https:.*?(jpg|jpeg|tiff|png)$/i.test(url);

/** 自訂頭像：名稱、圖片，或兩者（順序不拘） */
export async function setSender(
  context: BotContext,
  {
    match: {
      groups: { param1, param2 },
    },
  }: SenderMatch
): Promise<void> {
  if (param1 === undefined) {
    await context.replyText("使用方式：\n#自訂頭像 名稱 圖片\n#自訂頭像 名稱\n#自訂頭像 圖片");
    return;
  }

  const [name, iconUrl] = isPicture(param1) ? [param2, param1] : [param1, param2];

  if (name !== undefined && name.length > MAX_SENDER_NAME) {
    await context.replyText(`錯誤名稱：${name}\n名稱不行超過20個字`);
    return;
  }
  if (iconUrl !== undefined && !isPicture(iconUrl)) {
    await context.replyText(`錯誤圖片網址：${iconUrl}\n網址輸入錯誤`);
    return;
  }

  // Changed in place: the session keeps it, so later replies use it too.
  const sender = context.state.sender ?? {};
  if (name !== undefined) sender.name = name;
  if (iconUrl !== undefined) sender.iconUrl = iconUrl;

  const { source } = context.event;
  if (source.type !== "group") {
    await context.replyText("設定成功！\n注意：非群組用戶，自訂頭像非永久性！", { sender });
    return;
  }

  if (name !== undefined && iconUrl !== undefined) {
    await GroupConfigService.setSender(source.groupId, { name, icon: iconUrl });
  } else if (name !== undefined) {
    await GroupConfigService.setSenderName(source.groupId, name);
  } else if (iconUrl !== undefined) {
    await GroupConfigService.setSenderIcon(source.groupId, iconUrl);
  }

  await context.replyText("設定成功！", { sender });
}
