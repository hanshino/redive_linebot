import { queryBuilder, type Executor } from "../queryBuilder";

/** One reply of a global command. The replies of one command share its `key`. */
export interface GlobalReplyRow {
  no: number;
  key: string;
  keyword: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  messageType: string;
  reply: string;
  senderName: string | null;
  senderIcon: string | null;
}

export async function listReplies(trx?: Executor | null): Promise<GlobalReplyRow[]> {
  return await queryBuilder(trx)
    .selectFrom("global_orders")
    .select([
      "No as no",
      "Key as key",
      "KeyWord as keyword",
      "TouchType as touchType",
      "MessageType as messageType",
      "Reply as reply",
      "SenderName as senderName",
      "SenderIcon as senderIcon",
    ])
    .orderBy("Key")
    .execute();
}

export async function insertReplies(
  replies: readonly GlobalReplyRow[],
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("global_orders")
    .values(
      replies.map(reply => ({
        No: reply.no,
        Key: reply.key,
        KeyWord: reply.keyword,
        TouchType: reply.touchType,
        MessageType: reply.messageType,
        Reply: reply.reply,
        ModifyTS: new Date(),
        SenderName: reply.senderName,
        SenderIcon: reply.senderIcon,
      }))
    )
    .execute();
}

export async function deleteByKey(key: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx).deleteFrom("global_orders").where("Key", "=", key).execute();
}
