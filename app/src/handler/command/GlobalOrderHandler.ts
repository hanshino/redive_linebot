import type { NextFunction, Request, Response } from "express";
import * as GlobalOrderService from "../../service/command/GlobalOrderService";
import type { GlobalOrderFields, GlobalReply } from "../../service/command/GlobalOrderService";
import { optionalText, requiredText } from "../../util/optionalText";
import { fieldsOf } from "../../util/requestBody";

const MAX_REPLIES = 5;

function toReply(value: unknown): GlobalReply {
  const { messageType, reply } = fieldsOf(value);
  return {
    messageType:
      typeof messageType === "string" && messageType.trim() !== "" ? messageType : "text",
    reply: typeof reply === "string" ? reply : "",
  };
}

/** A text field, or `fallback` when the request leaves it out or empty. */
function textOr(value: unknown, fallback: string): string {
  const text = optionalText(value);
  return text === null || text === "" ? fallback : text;
}

/** A sender field to store: an empty one means the bot answers as itself. */
function senderField(value: unknown): string | null {
  const text = optionalText(value);
  return text === "" ? null : text;
}

/** The command an admin request describes, with a default for every field it leaves out. */
function orderFields(body: Readonly<Record<string, unknown>>): GlobalOrderFields {
  const { order = "", touchType, senderName, senderIcon, replyDatas } = body;
  return {
    order: requiredText(order),
    touchType: textOr(touchType, "1"),
    senderName: senderField(senderName),
    senderIcon: senderField(senderIcon),
    replyDatas: Array.isArray(replyDatas) ? replyDatas.slice(0, MAX_REPLIES).map(toReply) : [],
  };
}

function refuseWithoutReply(res: Response): void {
  res.status(400).json({ message: "至少需要一筆回覆" });
}

export async function showGlobalOrders(_req: Request, res: Response): Promise<void> {
  res.json(await GlobalOrderService.fetchAllData());
}

export async function deleteGlobalOrders(req: Request, res: Response): Promise<void> {
  await GlobalOrderService.deleteData(String(req.params["orderKey"]));
  res.json({});
}

export async function insertGlobalOrders(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const fields = orderFields(fieldsOf(req.body));
    if (fields.replyDatas.length === 0) {
      refuseWithoutReply(res);
      return;
    }
    await GlobalOrderService.insertData(fields);
    res.json({});
  } catch (error) {
    next(error);
  }
}

export async function updateGlobalOrders(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = fieldsOf(req.body);
    const orderKey = textOr(body["orderKey"], "");
    if (orderKey.trim() === "") {
      res.status(400).json({ message: "Order Key Missing." });
      return;
    }
    const fields = orderFields(body);
    if (fields.replyDatas.length === 0) {
      refuseWithoutReply(res);
      return;
    }
    await GlobalOrderService.updateData({ orderKey, ...fields });
    res.json({});
  } catch (error) {
    next(error);
  }
}
