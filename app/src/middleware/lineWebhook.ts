import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { failureStatus, verifySignature, type WebhookReceiver } from "../lib/bot/native/server";

const BODY_LIMIT = 3 * 1024 * 1024;

/** The HTTP side of POST /webhooks/line. LINE gets its 200 before any event is handled. */
export function createWebhookHandler(receiver: WebhookReceiver, channelSecret: string): Router {
  const handler = express.Router();

  handler.post(
    "/",
    (req, res, next) => {
      if (receiver.isClosing()) res.sendStatus(503);
      else if (Number(req.headers["content-length"]) > BODY_LIMIT) res.sendStatus(413);
      else next();
    },
    // Always consume the bounded raw bytes, even without Content-Type. Do not inflate signed bytes.
    express.raw({ type: () => true, limit: BODY_LIMIT, inflate: false }),
    verifySignature(channelSecret),
    (req, res) => {
      const accepted = receiver.accept(req.body);
      if (accepted.status !== 200) {
        res.sendStatus(accepted.status);
        return;
      }
      res.status(200).end();
      accepted.start();
    }
  );

  handler.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const status = failureStatus(error);
    if (status === 500) receiver.report("request", error);
    res.sendStatus(status);
  });

  return handler;
}
