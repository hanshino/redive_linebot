import { randomUUID } from "node:crypto";
import * as GlobalOrderModel from "../../model/command/GlobalOrder";
import type { GlobalReplyRow } from "../../model/command/GlobalOrder";
import { transaction } from "../../model/queryBuilder";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fieldsOf } from "../../util/requestBody";

const CACHE_SECONDS = 60 * 60;

export interface GlobalReply {
  messageType: string;
  reply: string;
}

/** A command every group with global commands enabled answers to. */
export interface GlobalOrderFields {
  order: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  senderName: string | null;
  senderIcon: string | null;
  replyDatas: readonly GlobalReply[];
}

export interface GlobalOrder extends GlobalOrderFields {
  orderKey: string;
  replyDatas: (GlobalReply & { no: number })[];
}

const isTextOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

function isStoredReply(value: unknown): boolean {
  const { no, messageType, reply } = fieldsOf(value);
  return typeof no === "number" && typeof messageType === "string" && typeof reply === "string";
}

function isGlobalOrder(value: unknown): value is GlobalOrder {
  const { orderKey, order, touchType, senderName, senderIcon, replyDatas } = fieldsOf(value);
  return (
    typeof orderKey === "string" &&
    typeof order === "string" &&
    typeof touchType === "string" &&
    isTextOrNull(senderName) &&
    isTextOrNull(senderIcon) &&
    Array.isArray(replyDatas) &&
    replyDatas.every(isStoredReply)
  );
}

/** Every global command. */
export async function fetchAllData(): Promise<GlobalOrder[]> {
  const cached = await redis.get(redisKeys.globalCommands);
  if (cached !== null) {
    const orders: unknown = JSON.parse(cached);
    if (Array.isArray(orders) && orders.every(isGlobalOrder)) return orders;
  }

  const orders = groupByKey(await GlobalOrderModel.listReplies());
  void redis.set(redisKeys.globalCommands, JSON.stringify(orders), {
    expiration: { type: "EX", value: CACHE_SECONDS },
  });
  return orders;
}

function groupByKey(rows: readonly GlobalReplyRow[]): GlobalOrder[] {
  const orders = new Map<string, GlobalOrder>();
  for (const row of rows) {
    const order = orders.get(row.key) ?? {
      orderKey: row.key,
      order: row.keyword,
      touchType: row.touchType,
      replyDatas: [],
      senderName: row.senderName,
      senderIcon: row.senderIcon,
    };
    order.replyDatas.push({ no: row.no, messageType: row.messageType, reply: row.reply });
    orders.set(row.key, order);
  }
  return [...orders.values()];
}

function toRows(key: string, fields: GlobalOrderFields): GlobalReplyRow[] {
  return fields.replyDatas.map(({ messageType, reply }, no) => ({
    no,
    key,
    keyword: fields.order,
    touchType: fields.touchType,
    messageType,
    reply,
    senderName: fields.senderName,
    senderIcon: fields.senderIcon,
  }));
}

export async function insertData(fields: GlobalOrderFields): Promise<void> {
  await GlobalOrderModel.insertReplies(toRows(randomUUID(), fields));
  resetCache();
}

/**
 * Replaces all the rows of this key, so that adding, removing, reordering and editing replies all
 * behave the same.
 */
export async function updateData({
  orderKey,
  ...fields
}: GlobalOrderFields & { orderKey: string }): Promise<void> {
  await transaction(async trx => {
    await GlobalOrderModel.deleteByKey(orderKey, trx);
    await GlobalOrderModel.insertReplies(toRows(orderKey, fields), trx);
  });
  resetCache();
}

export async function deleteData(orderKey: string): Promise<void> {
  await GlobalOrderModel.deleteByKey(orderKey);
  resetCache();
}

function resetCache(): void {
  void redis.del(redisKeys.globalCommands);
}
