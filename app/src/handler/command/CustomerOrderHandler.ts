import type { Request, Response } from "express";
import * as CustomerOrderService from "../../service/command/CustomerOrderService";
import { optionalText, requiredText } from "../../util/optionalText";
import { bodyFields } from "../../util/requestBody";
import { callerOf } from "../../util/sessionProfile";

// These endpoints answer 200 when they refuse a request; the client reads `status`.
const BAD_REQUEST = { status: "fail", errMsg: "Bad Request.", code: 0 };

const isMissing = (value: unknown): boolean =>
  value === "" || value === null || value === undefined;

function sourceIdOf(req: Request): string {
  return String(req.params["sourceId"]);
}

/** A sender field to store: an empty one means the bot answers as itself. */
function senderField(value: unknown): string | null {
  const text = optionalText(value);
  return text === "" ? null : text;
}

export async function fetchCustomerOrders(req: Request, res: Response): Promise<void> {
  const orders = await CustomerOrderService.queryOrderBySourceId(sourceIdOf(req));
  res.json(orders.map(order => ({ ...order, createTS: new Date(order.createDTM).getTime() })));
}

export async function updateOrder(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  await CustomerOrderService.updateOrder(sourceIdOf(req), bodyFields(req.body), userId);
  res.json({});
}

export async function insertOrder(req: Request, res: Response): Promise<void> {
  const { order, touchType, senderName, senderIcon, replyDatas } = bodyFields(req.body);
  if (isMissing(order) || isMissing(touchType)) {
    res.json(BAD_REQUEST);
    return;
  }

  if (!Array.isArray(replyDatas)) throw new TypeError("replyDatas must be a list");
  const replies = replyDatas.map((data: unknown) => bodyFields(data));
  if (replies.some(({ reply, messageType }) => isMissing(reply) || isMissing(messageType))) {
    res.json(BAD_REQUEST);
    return;
  }

  await CustomerOrderService.insertOrder({
    sourceId: sourceIdOf(req),
    order: requiredText(order),
    touchType: requiredText(touchType),
    replies: replies.map(({ reply, messageType }) => ({
      reply: requiredText(reply),
      messageType: requiredText(messageType),
    })),
    senderName: senderField(senderName),
    senderIcon: senderField(senderIcon),
    userId: callerOf(req).userId,
  });
  res.json({});
}

export async function setCustomerOrderStatus(req: Request, res: Response): Promise<void> {
  const status = parseInt(String(bodyFields(req.body)["status"]), 10);
  if (status !== 0 && status !== 1) {
    res.json(BAD_REQUEST);
    return;
  }

  await CustomerOrderService.setStatus(
    {
      orderKey: String(req.params["orderKey"]),
      sourceId: sourceIdOf(req),
      modifyUser: callerOf(req).userId,
    },
    status
  );
  res.json({});
}
