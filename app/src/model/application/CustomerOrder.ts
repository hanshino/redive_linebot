import { queryBuilder, type Executor } from "../queryBuilder";

const COLUMNS = [
  "No as no",
  "SourceId as sourceId",
  "OrderKey as orderKey",
  "CusOrder as cusOrder",
  "TouchType as touchType",
  "MessageType as messageType",
  "Reply as reply",
  "Substitution as substitution",
  "CreateDTM as createDTM",
  "CreateUser as createUser",
  "ModifyDTM as modifyDTM",
  "ModifyUser as modifyUser",
  "SenderName as senderName",
  "SenderIcon as senderIcon",
  "TouchDTM as touchDTM",
  "Status as status",
] as const;

/** One reply of a custom command. The replies of one command share its `orderKey`. */
export interface CustomerOrderRow {
  no: number;
  sourceId: string;
  orderKey: string;
  cusOrder: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  messageType: string;
  reply: string;
  /** What LINE puts in the {user0} placeholders of the reply. */
  substitution: unknown;
  createDTM: Date;
  createUser: string;
  modifyDTM: Date | null;
  modifyUser: string;
  senderName: string | null;
  senderIcon: string | null;
  touchDTM: Date | null;
  status: number | null;
}

export interface NewReply {
  no: number;
  sourceId: string;
  orderKey: string;
  cusOrder: string;
  touchType: string;
  messageType: string;
  reply: string;
  substitution?: object | undefined;
  createUser: string;
  modifyUser: string;
  modifyDTM?: Date | undefined;
  senderName?: string | null | undefined;
  senderIcon?: string | null | undefined;
}

/** One reply of one source's command. */
export interface ReplyKey {
  sourceId: string;
  orderKey: string;
  no: number;
}

export interface ReplyChanges {
  cusOrder: string;
  touchType: string;
  messageType: string;
  reply: string;
  modifyUser: string;
  /** An absent sender field is left as it is. */
  senderName?: string | null | undefined;
  senderIcon?: string | null | undefined;
}

export async function insertReplies(
  replies: readonly NewReply[],
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("customer_order")
    .values(
      replies.map(reply => ({
        No: reply.no,
        SourceId: reply.sourceId,
        OrderKey: reply.orderKey,
        CusOrder: reply.cusOrder,
        TouchType: reply.touchType,
        MessageType: reply.messageType,
        Reply: reply.reply,
        Substitution: reply.substitution === undefined ? null : JSON.stringify(reply.substitution),
        CreateDTM: new Date(),
        CreateUser: reply.createUser,
        ModifyDTM: reply.modifyDTM ?? null,
        ModifyUser: reply.modifyUser,
        SenderName: reply.senderName ?? null,
        SenderIcon: reply.senderIcon ?? null,
      }))
    )
    .execute();
}

/** The commands of a source, one row per reply; only those with `status` when it is given. */
export async function listBySource(
  sourceId: string,
  status?: number,
  trx?: Executor | null
): Promise<CustomerOrderRow[]> {
  const query = queryBuilder(trx)
    .selectFrom("customer_order")
    .select(COLUMNS)
    .where("SourceId", "=", sourceId);
  return await (status === undefined ? query : query.where("Status", "=", status)).execute();
}

/** The enabled commands of a source that `cusOrder` triggers, one row per reply. */
export async function listEnabledByOrder(
  sourceId: string,
  cusOrder: string,
  trx?: Executor | null
): Promise<CustomerOrderRow[]> {
  return await queryBuilder(trx)
    .selectFrom("customer_order")
    .select(COLUMNS)
    .where("SourceId", "=", sourceId)
    .where("CusOrder", "=", cusOrder)
    .where("Status", "=", 1)
    .execute();
}

/** @param status 0:關閉，1:啟用 */
export async function setStatus(
  { sourceId, orderKey, modifyUser }: { sourceId: string; orderKey: string; modifyUser: string },
  status: number,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("customer_order")
    .set({ Status: status, ModifyUser: modifyUser, ModifyDTM: new Date() })
    .where("SourceId", "=", sourceId)
    .where("OrderKey", "=", orderKey)
    .execute();
}

/** Records that a command was just used. */
export async function touch(
  sourceId: string,
  cusOrder: string,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("customer_order")
    .set({ TouchDTM: new Date() })
    .where("SourceId", "=", sourceId)
    .where("CusOrder", "=", cusOrder)
    .where("Status", "=", 1)
    .execute();
}

/** Disables every command of a source. */
export async function disableAll(sourceId: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .updateTable("customer_order")
    .set({ Status: 0, ModifyDTM: new Date(), ModifyUser: "system" })
    .where("SourceId", "=", sourceId)
    .execute();
}

/** Whether the command has a reply number `no`, whatever source it belongs to. */
export async function hasReply(
  orderKey: string,
  no: number,
  trx?: Executor | null
): Promise<boolean> {
  const row = await queryBuilder(trx)
    .selectFrom("customer_order")
    .select(["No", "OrderKey"])
    .where("OrderKey", "=", orderKey)
    .where("No", "=", no)
    .executeTakeFirst();
  return row !== undefined;
}

export async function updateReply(
  { sourceId, orderKey, no }: ReplyKey,
  changes: ReplyChanges,
  trx?: Executor | null
): Promise<void> {
  const { senderName, senderIcon } = changes;
  await queryBuilder(trx)
    .updateTable("customer_order")
    .set({
      MessageType: changes.messageType,
      Reply: changes.reply,
      CusOrder: changes.cusOrder,
      TouchType: changes.touchType,
      ...(senderName === undefined ? {} : { SenderName: senderName }),
      ...(senderIcon === undefined ? {} : { SenderIcon: senderIcon }),
      ModifyDTM: new Date(),
      ModifyUser: changes.modifyUser,
    })
    .where("No", "=", no)
    .where("OrderKey", "=", orderKey)
    .where("SourceId", "=", sourceId)
    .execute();
}

/** Deletes the command's replies numbered `no` and up. */
export async function deleteRepliesFrom(
  { sourceId, orderKey, no }: ReplyKey,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .deleteFrom("customer_order")
    .where("SourceId", "=", sourceId)
    .where("OrderKey", "=", orderKey)
    .where("No", ">=", no)
    .execute();
}

/** Deletes the replies disabled before `date`. */
export async function deleteDisabledBefore(date: Date, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .deleteFrom("customer_order")
    .where("Status", "=", 0)
    .where("ModifyDTM", "<", date)
    .execute();
}

/** Deletes the enabled replies last used before `date`. @returns how many */
export async function deleteUnusedSince(date: Date, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("customer_order")
    .where("Status", "=", 1)
    .where("TouchDTM", "<", date)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/** @returns how many rows were deleted */
export async function deleteBySources(
  sourceIds: readonly string[],
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("customer_order")
    .where("SourceId", "in", sourceIds)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
