import minimist from "minimist";
import * as CustomerOrderService from "../../service/CustomerOrderService";
import type { OrderReply, StoredOrder } from "../../service/CustomerOrderService";
import * as CustomerOrderTemplate from "../../templates/application/CustomerOrder/line";
import { getLiffUri } from "../../templates/common";
import { randomItem } from "../../util/random";
import { recordSign } from "../../util/traffic";
import * as umami from "../../util/umami";
import { send, type ReplyContext } from "./orderReply";

interface Mentionee {
  type: string;
  index: number;
  length: number;
  userId?: string;
}

/** When each how-to card was last sent to this chat. */
interface SentCoolDown {
  CusInsert?: number;
  CusDelete?: number;
}

interface BotContext extends ReplyContext {
  event: {
    message: { text: string; mention?: { mentionees?: Mentionee[] } };
    source: { type: string; groupId?: string; roomId?: string; userId?: string };
  };
  state: ReplyContext["state"] & { sentCoolDown: SentCoolDown };
  setState: (patch: { sentCoolDown: SentCoolDown }) => void;
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

const MANUAL_COOLDOWN_MS = 60 * 1000;
const MAX_SENDER_NAME = 20;

const isImage = (text: string): boolean => /^https:.*?(jpg|jpeg|tiff|png)$/i.test(text);
const isSenderName = (text: string): boolean =>
  text.length <= MAX_SENDER_NAME && !text.includes("http");

/** 分析回復內容，以 | 分隔，每一段是文字或圖片連結 */
function parseReplies(text: string): OrderReply[] {
  return text
    .split("|")
    .filter(reply => reply.trim() !== "")
    .map(reply => ({ messageType: isImage(reply) ? "image" : "text", reply }));
}

/** The sender a `--sender` option names: a picture, a name, or both when it is given twice. */
function parseSender(option: unknown): { senderName?: string; senderIcon?: string } {
  const values: readonly unknown[] = Array.isArray(option) ? option : [option];
  const sender: { senderName?: string; senderIcon?: string } = {};
  for (const value of values) {
    if (typeof value !== "string") continue;
    if (isImage(value)) sender.senderIcon = value;
    else if (isSenderName(value)) sender.senderName = value;
  }
  return sender;
}

/** Turns each member mentioned in the reply into a placeholder LINE fills in; @all stays text. */
function substituteMentions(
  text: string,
  message: string,
  mentionees: readonly Mentionee[]
): { reply: string; substitution: object } {
  let reply = text;
  const substitution: Record<string, object> = {};
  mentionees.forEach(({ type, index, length, userId }, position) => {
    if (type === "all") return;
    const placeholder = `user${String(position)}`;
    substitution[placeholder] = { type: "mention", mentionee: { type: "user", userId } };
    reply = reply.replace(message.substring(index, index + length), `{${placeholder}}`);
  });
  return { reply, substitution };
}

/** The chat a command belongs to. */
function getSourceId({ event: { source } }: BotContext): string {
  const sourceId = source.groupId ?? source.roomId ?? source.userId;
  if (sourceId === undefined) throw new TypeError("The event has no source id");
  return sourceId;
}

function getUserId({ event: { source } }: BotContext): string {
  if (source.userId === undefined) throw new TypeError("The event has no user id");
  return source.userId;
}

/** Sends a how-to card, at most once a minute per chat. */
async function replyManual(
  context: BotContext,
  name: keyof SentCoolDown,
  altText: string,
  manual: object
): Promise<void> {
  const now = Date.now();
  const { sentCoolDown } = context.state;
  const sentAt = sentCoolDown[name];

  if (sentAt === undefined || now - sentAt > MANUAL_COOLDOWN_MS) {
    context.setState({ sentCoolDown: { ...sentCoolDown, [name]: now } });
    await context.replyFlex(altText, manual);
  } else if (context.event.source.type !== "user") {
    await context.replyText("剛剛才發送此訊息，我才不想洗版..");
  }
}

async function replyInsertManual(context: BotContext): Promise<void> {
  await replyManual(
    context,
    "CusInsert",
    "新增指令說明",
    CustomerOrderTemplate.generateInsertManual()
  );
}

/**
 * 新增自訂指令
 * @param props.touchType 觸發類型，1:完全符合，2:部分符合
 */
export async function insertCustomerOrder(
  context: BotContext,
  { touchType }: { touchType: number }
): Promise<void> {
  recordSign("insertCustomerOrder");
  const { text, mention } = context.event.message;
  const args: { _: readonly (string | number)[]; [option: string]: unknown } = minimist(
    text.split(/\s+/)
  );
  const [prefix, orderArgument] = args._;

  if (orderArgument === undefined) {
    await replyInsertManual(context);
    return;
  }

  const order = String(orderArgument);
  const { reply, substitution } = substituteMentions(
    text.replace(String(prefix), "").replace(order, "").trim(),
    text,
    mention?.mentionees ?? []
  );
  const replies = parseReplies(reply);
  if (replies.length === 0) {
    await replyInsertManual(context);
    return;
  }

  await CustomerOrderService.insertOrder({
    sourceId: getSourceId(context),
    order,
    touchType: String(touchType),
    replies,
    substitution,
    ...parseSender(args["sender"]),
    userId: getUserId(context),
  });
  await context.replyText(`${order} 新增成功`);
}

/**
 * 挑選指令，挑選規則如下
 * 1. 全符合優先
 * 2. 多指令隨機挑選
 */
function chooseOrderKey(orders: readonly StoredOrder[], message: string): string | undefined {
  const exact = orders.filter(
    ({ touchType, cusOrder }) => touchType === "1" && cusOrder === message
  );
  const matches =
    exact.length > 0
      ? exact
      : orders.filter(({ touchType, cusOrder }) => touchType === "2" && message.includes(cusOrder));
  return randomItem([...new Set(matches.map(({ orderKey }) => orderKey))]);
}

/**
 * 辨識訊息是否為自訂指令，是的話回覆
 * @returns false when the message triggers no command
 */
export async function CustomerOrderDetect(context: BotContext): Promise<boolean> {
  const sourceId = getSourceId(context);
  const { text } = context.event.message;
  const orders = await CustomerOrderService.queryOrderBySourceId(sourceId, 1);

  const chosenKey = chooseOrderKey(orders, text.trim());
  const replies = orders.filter(({ orderKey }) => orderKey === chosenKey);
  const [first] = replies;
  if (!first) return false;

  recordSign("CustomerOrderDetect");
  umami.track(
    "customer_order_hit",
    "/bot/application/customer_order",
    umami.getSourceData(context)
  );
  // 紀錄最近一次觸發時間，用於日後回收無用處之指令。
  CustomerOrderService.touchOrder(text, sourceId);

  await send(context, replies, { name: first.senderName, iconUrl: first.senderIcon });
  return true;
}

/** 移除自訂指令；同名指令不只一個時，列出來讓使用者指定 */
export async function deleteCustomerOrder(
  context: BotContext,
  { match }: { match: { groups?: { order?: string; orderKey?: string } } }
): Promise<void> {
  recordSign("deleteCustomerOrder");
  const { order, orderKey: keyPrefix } = match.groups ?? {};
  if (order === undefined) {
    await replyManual(
      context,
      "CusDelete",
      "刪除指令說明",
      CustomerOrderTemplate.generateDeleteManual()
    );
    return;
  }

  const sourceId = getSourceId(context);
  const candidates = await CustomerOrderService.queryOrderToDelete(order, sourceId);
  const [first] = candidates;
  if (!first) {
    await context.replyText(`未搜尋到"${order}"的指令`);
    return;
  }

  const named =
    keyPrefix === undefined
      ? undefined
      : candidates.find(({ orderKey }) => orderKey.startsWith(keyPrefix));
  const target = named ?? (candidates.length === 1 ? first : undefined);
  if (target) {
    await CustomerOrderService.setStatus(
      { orderKey: target.orderKey, sourceId, modifyUser: getUserId(context) },
      0
    );
    await context.replyText(`"${order}"刪除成功！`);
    return;
  }

  // 需列出清單，請使用者指定
  await context.replyFlex("刪除指令列表", CustomerOrderTemplate.generateDeleteOptions(candidates));
}

/** 指令列表：這個聊天室的自訂指令管理頁連結 */
export async function showOrderManager(context: BotContext): Promise<void> {
  const uri = `${getLiffUri("full")}/source/${getSourceId(context)}/customer/orders`;
  await context.replyFlex("指令管理", CustomerOrderTemplate.generateOrderManager(uri));
}
