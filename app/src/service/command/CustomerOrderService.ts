import { randomUUID } from "node:crypto";
import * as CustomerOrder from "../../model/command/CustomerOrder";
import type { CustomerOrderRow } from "../../model/command/CustomerOrder";
import { transaction } from "../../model/queryBuilder";
import { DefaultLogger } from "../../util/logger";
import { optionalText, requiredText } from "../../util/optionalText";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fieldsOf } from "../../util/requestBody";

const CACHE_SECONDS = 60 * 60;

/** One reply of a custom command. From the cache its dates are ISO text. */
export type StoredOrder = Omit<CustomerOrderRow, "createDTM" | "modifyDTM" | "touchDTM"> & {
  createDTM: Date | string;
  modifyDTM: Date | string | null;
  touchDTM: Date | string | null;
};

export interface OrderReply {
  messageType: string;
  reply: string;
}

export interface NewOrder {
  sourceId: string;
  order: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  replies: readonly OrderReply[];
  substitution?: object;
  senderName?: string | null | undefined;
  senderIcon?: string | null | undefined;
  userId: string;
}

function resetCache(sourceId: string): void {
  void redis.del(redisKeys.customCommands(sourceId));
  void redis.del(redisKeys.customCommands(sourceId, 1));
  void redis.del(redisKeys.customCommands(sourceId, 0));
}

const TEXT_FIELDS = [
  "sourceId",
  "orderKey",
  "cusOrder",
  "touchType",
  "messageType",
  "reply",
  "createDTM",
  "createUser",
  "modifyUser",
];
const NULLABLE_TEXT_FIELDS = ["modifyDTM", "senderName", "senderIcon", "touchDTM"];

function isStoredOrder(value: unknown): value is StoredOrder {
  const fields = fieldsOf(value);
  const { no, status } = fields;
  return (
    typeof no === "number" &&
    (status === null || typeof status === "number") &&
    "substitution" in fields &&
    TEXT_FIELDS.every(name => typeof fields[name] === "string") &&
    NULLABLE_TEXT_FIELDS.every(name => fields[name] === null || typeof fields[name] === "string")
  );
}

/** Adds a command, one row per reply. */
export async function insertOrder({
  sourceId,
  order,
  touchType,
  replies,
  substitution,
  senderName,
  senderIcon,
  userId,
}: NewOrder): Promise<void> {
  if (replies.length === 0) throw new TypeError("A custom command needs a reply");
  const orderKey = randomUUID();
  resetCache(sourceId);
  await CustomerOrder.insertReplies(
    replies.map(({ messageType, reply }, no) => ({
      no,
      sourceId,
      orderKey,
      cusOrder: order,
      touchType,
      messageType,
      reply,
      substitution,
      createUser: userId,
      modifyUser: userId,
      senderName,
      senderIcon,
    }))
  );
}

/** The commands of a source, one row per reply; only those with `status` when it is given. */
export async function queryOrderBySourceId(
  sourceId: string,
  status?: number
): Promise<StoredOrder[]> {
  const key = redisKeys.customCommands(sourceId, status);
  const cached = await redis.get(key);
  if (cached !== null) {
    const orders: unknown = JSON.parse(cached);
    if (Array.isArray(orders) && orders.every(isStoredOrder)) return orders;
  }

  const orders = await CustomerOrder.listBySource(sourceId, status);
  void redis.set(key, JSON.stringify(orders), {
    expiration: { type: "EX", value: CACHE_SECONDS },
  });
  return orders;
}

/** The enabled commands of a source that `order` triggers, one row per reply. */
export async function queryOrderToDelete(
  order: string,
  sourceId: string
): Promise<CustomerOrderRow[]> {
  return await CustomerOrder.listEnabledByOrder(sourceId, order);
}

/** @param status 0:關閉，1:啟用 */
export async function setStatus(
  target: { orderKey: string; sourceId: string; modifyUser: string },
  status: number
): Promise<void> {
  resetCache(target.sourceId);
  await CustomerOrder.setStatus(target, status);
}

/** Records the last use of a command without making its reply wait. Never throws. */
export function touchOrder(order: string, sourceId: string): void {
  CustomerOrder.touch(sourceId, order).catch((error: unknown) => {
    DefaultLogger.error("[customer-order] touch failed", error);
  });
}

/** Disables every command of a source the bot has left. */
export async function orderShutdown(sourceId: string): Promise<void> {
  resetCache(sourceId);
  await CustomerOrder.disableAll(sourceId);
}

/**
 * Rewrites a command as an admin request describes it: { orderKey, order, touchType, senderName,
 * senderIcon, replyDatas }. A failure changes nothing and is only logged: the caller is not told.
 */
export async function updateOrder(
  sourceId: string,
  fields: Readonly<Record<string, unknown>>,
  modifyUser: string
): Promise<void> {
  try {
    await rewriteOrder(sourceId, fields, modifyUser);
  } catch (error) {
    DefaultLogger.error("[customer-order] update failed", error);
    return;
  }
  resetCache(sourceId);
}

function toReply(value: unknown): OrderReply {
  const { messageType, reply } = fieldsOf(value);
  return { messageType: requiredText(messageType), reply: requiredText(reply) };
}

async function rewriteOrder(
  sourceId: string,
  fields: Readonly<Record<string, unknown>>,
  modifyUser: string
): Promise<void> {
  const { replyDatas, senderName, senderIcon } = fields;
  if (!Array.isArray(replyDatas)) throw new TypeError("replyDatas must be a list");
  const replies = replyDatas.map(toReply);
  const orderKey = requiredText(fields["orderKey"]);
  // Only read when there is a reply to write: with none left the command is deleted.
  const order = replies.length === 0 ? "" : requiredText(fields["order"]);
  const touchType = replies.length === 0 ? "" : requiredText(fields["touchType"]);
  const sender = {
    senderName: senderName === undefined ? undefined : optionalText(senderName),
    senderIcon: senderIcon === undefined ? undefined : optionalText(senderIcon),
  };

  await transaction(async trx => {
    const stored = await Promise.all(
      replies.map(async (_reply, no) => await CustomerOrder.hasReply(orderKey, no, trx))
    );
    for (const [no, reply] of replies.entries()) {
      const changes = { cusOrder: order, touchType, ...reply, ...sender, modifyUser };
      if (stored[no] === true) {
        await CustomerOrder.updateReply({ sourceId, orderKey, no }, changes, trx);
      } else {
        await CustomerOrder.insertReplies(
          [{ ...changes, no, sourceId, orderKey, createUser: modifyUser, modifyDTM: new Date() }],
          trx
        );
      }
    }
    await CustomerOrder.deleteRepliesFrom({ sourceId, orderKey, no: replies.length }, trx);
  });
}
