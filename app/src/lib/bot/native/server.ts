// The webhook without its HTTP side: which requests are taken, and what then happens to their
// events. src/middleware/lineWebhook turns this into an Express handler.
import {
  JSONParseError,
  SignatureValidationFailed,
  middleware as lineSignature,
} from "@line/bot-sdk";
import type { Express, RequestHandler } from "express";
import { fieldsOf } from "../../../util/requestBody";
import type { LineClient } from "./client";
import { LineContext, type BotLogger, type BotState, type RawLineEvent } from "./context";
import { run, type BotAction } from "./router";
import type { StateStore } from "./state-store";

export interface ReceiverOptions {
  app: BotAction;
  /** Driven with exactly { error } when `app` or the reply fails. */
  errorHandler?: BotAction;
  client: LineClient;
  store: StateStore;
  initialState?: BotState;
  logger?: BotLogger;
}

/** Whether a request was taken; if so, `start` handles its events once LINE has its 200. */
export type Acceptance = { status: 200; start: () => void } | { status: 400 | 503 };

export interface WebhookReceiver {
  /** True once draining: no request is taken any more. */
  isClosing: () => boolean;
  /** @param body the parsed body of a request whose signature was verified */
  accept: (body: unknown) => Acceptance;
  /** Logs a failure without the details an SDK error can carry. */
  report: (phase: string, error: unknown) => void;
  /** Stops taking requests and waits for the events already taken. */
  drain: () => Promise<void>;
}

export interface WebhookOptions extends ReceiverOptions {
  channelSecret: string;
  /** Builds the HTTP side (src/middleware/lineWebhook), which this layer may not import. */
  http: (receiver: WebhookReceiver, channelSecret: string) => RequestHandler;
}

/** Reads a field that may be inherited, as the status of an HTTP error is. */
function fieldIn(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

/** LINE signed the body, so an event with a type has the fields LINE documents for it. */
function isRawEvent(value: unknown): value is RawLineEvent {
  const { type } = fieldsOf(value);
  return typeof type === "string" && type !== "";
}

export function createWebhookReceiver({
  app: entry,
  errorHandler,
  client,
  store,
  initialState,
  logger = console,
}: ReceiverOptions): WebhookReceiver {
  if (typeof entry !== "function") throw new TypeError("Missing native bot entry action");
  const pending = new Set<Promise<void>>();
  let closing = false;

  function report(phase: string, error: unknown): void {
    // Do not dump SDK errors: they can carry request headers/access tokens.
    try {
      logger.error("Native webhook failure", {
        phase,
        name: fieldIn(error, "name"),
        code: fieldIn(error, "code"),
      });
    } catch {
      // Logging failures must not turn already-ACKed work into unhandled rejections.
    }
  }

  async function processEvent(
    rawEvent: RawLineEvent,
    destination: string | undefined,
    source: unknown
  ): Promise<void> {
    let phase = "read";
    try {
      const state = await store.read(source);
      const context = new LineContext({
        client,
        rawEvent,
        destination,
        state,
        initialState,
        logger,
      });
      phase = "handler";
      try {
        await run(entry, context);
        phase = "reply";
        await context.handlerDidEnd();
      } catch (error) {
        if (!errorHandler) throw error;
        phase = "errorHandler";
        // Drive the error action with exactly { error }, including its continuations.
        await run(errorHandler, context, { error });
      }
      phase = "write";
      context.isSessionWritten = true;
      await store.write(source, context.state);
    } catch (error) {
      report(phase, error);
    }
  }

  function accept(body: unknown): Acceptance {
    const { destination, events: received } = fieldsOf(body);
    if (
      !Array.isArray(received) ||
      (destination !== undefined && typeof destination !== "string") ||
      !received.every(isRawEvent)
    ) {
      return { status: 400 };
    }
    // A request may have been reading its body when drain started.
    if (closing) return { status: 503 };
    const events: { event: RawLineEvent; source: unknown }[] = [];
    for (const event of received) {
      if (typeof event.replyToken === "string" && /^(0+|f+)$/.test(event.replyToken)) continue;
      try {
        store.sourceKey(event.source);
        // Capture the queue/persistence identity before middleware enriches rawEvent.source.
        events.push({ event, source: { ...event.source } });
      } catch (error) {
        report("source", error);
        return { status: 400 };
      }
    }
    return {
      status: 200,
      start: () => {
        if (events.length === 0) return;
        // Track the scheduled callback too: store.drain alone misses ACKed, not-yet-enqueued work.
        const work = new Promise<void>(resolve => {
          setImmediate(resolve);
        })
          .then(async () => {
            await Promise.all(
              events.map(({ event, source }) =>
                store.runSerial(source, () => processEvent(event, destination, source))
              )
            );
          })
          .catch((error: unknown) => {
            report("queue", error);
          });
        pending.add(work);
        void work.then(() => pending.delete(work));
      },
    };
  }

  return {
    isClosing: () => closing,
    accept,
    report,
    drain: async () => {
      closing = true;
      await Promise.all(pending);
      await store.drain();
    },
  };
}

/** Checks x-line-signature against the raw bytes in `req.body`, then replaces them with the JSON. */
export const verifySignature = (channelSecret: string): RequestHandler =>
  lineSignature({ channelSecret });

/** The status LINE gets for a request that failed before its events were looked at. */
export function failureStatus(error: unknown): 400 | 401 | 413 | 415 | 500 {
  const status = fieldIn(error, "status");
  if (error instanceof SignatureValidationFailed) return 401;
  if (status === 413) return 413;
  if (fieldIn(error, "type") === "encoding.unsupported") return 415;
  return error instanceof JSONParseError || status === 400 ? 400 : 500;
}

export function mountWebhook(
  server: Express,
  { http, channelSecret, ...options }: WebhookOptions
): WebhookReceiver {
  const receiver = createWebhookReceiver(options);
  server.use("/webhooks/line", http(receiver, channelSecret));
  return receiver;
}
