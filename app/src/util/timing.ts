import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import { envText } from "./env";
import { DefaultLogger } from "./Logger";
import * as queryProfiler from "./queryProfiler";

/** Every middleware declares its own part of the bot context, so only that much is common. */
interface TimedContext {
  event: object;
  client?: unknown;
}

/** What a log line reads from the event, where it is there. */
interface TimedEvent {
  isText?: boolean;
  text?: string | null;
  isPayload?: boolean;
  payload?: string | null;
  _rawEvent?: { type?: string };
}

interface TimingEntry {
  start: number;
  stages: [name: string, ms: number][];
  steps: [label: string, ms: number][];
  label: string;
}

const ENABLED = process.env["TIMING_DISABLED"] !== "1";
const SLOW_STAGE_MS = Number(envText("TIMING_SLOW_STAGE_MS", "50"));
// 與 SLOW_STAGE_MS 對齊：任何 stage 觸發時，總時間 breakdown 也會印出。
const SLOW_TOTAL_MS = Number(envText("TIMING_SLOW_TOTAL_MS", "50"));
// LINE reply 在群組通常 50–150ms，超過此閾值代表 LINE 端疑似有延遲。
const SLOW_API_MS = Number(envText("TIMING_SLOW_API_MS", "100"));
const STAGE_REPORT_THRESHOLD_MS = 5;

const timingMap = new WeakMap<object, TimingEntry>();
const timingAls = new AsyncLocalStorage<{ entry: TimingEntry }>();
const patchedClients = new WeakSet<object>();

function getEventLabel(context: TimedContext): string {
  try {
    const ev: TimedEvent = context.event;
    if (ev.isText === true) return `text:${(ev.text ?? "").slice(0, 24)}`;
    if (ev.isPayload === true) return postbackLabel(ev.payload);
    const type = ev._rawEvent?.type ?? "";
    return type === "" ? "event" : type;
  } catch {
    return "event";
  }
}

function postbackLabel(payload: string | null | undefined): string {
  try {
    const parsed: unknown = JSON.parse(String(payload));
    if (parsed === null) return "postback";
    const action = typeof parsed === "object" && "action" in parsed ? parsed.action : undefined;
    return `postback:${typeof action === "string" && action !== "" ? action : "?"}`;
  } catch {
    return "postback";
  }
}

function ensureEntry(context: TimedContext): TimingEntry {
  let entry = timingMap.get(context);
  if (!entry) {
    entry = {
      start: performance.now(),
      stages: [],
      steps: [],
      label: getEventLabel(context),
    };
    timingMap.set(context, entry);
  }
  return entry;
}

/** Times one middleware of the bot chain. */
export function withTiming<C extends TimedContext, P, R>(
  name: string,
  mw: (context: C, props: P) => R | Promise<R>
): (context: C, props: P) => R | Promise<R> {
  if (!ENABLED) return mw;
  return async (context, props) => {
    const entry = ensureEntry(context);
    const start = performance.now();
    try {
      return await mw(context, props);
    } finally {
      const dur = performance.now() - start;
      entry.stages.push([name, dur]);
      if (dur >= SLOW_STAGE_MS) {
        DefaultLogger.info(
          `[timing] stage=${name} dur=${dur.toFixed(1)}ms event=${getEventLabel(context)}`
        );
      }
    }
  };
}

/**
 * 在 chain stage 內部對更細的 await 段落計時。
 * 與 withTiming 不同：steps 不參與 unaccounted 計算（避免巢狀重複），
 * 純粹做為 breakdown 輔助線。
 */
export async function time<T>(label: string, fn: () => T | Promise<T>): Promise<T> {
  if (!ENABLED) return await fn();
  const entry = timingAls.getStore()?.entry;
  if (!entry) return await fn();
  const start = performance.now();
  try {
    return await fn();
  } finally {
    const dur = performance.now() - start;
    entry.steps.push([label, dur]);
    if (dur >= SLOW_STAGE_MS) {
      DefaultLogger.info(`[timing] step=${label} dur=${dur.toFixed(1)}ms event=${entry.label}`);
    }
  }
}

/** Times a whole chain; `chainAction` is what the bot's `chain()` returns. */
export function wrapChain<C extends TimedContext, P>(
  chainAction: (context: C, props: P) => unknown
): (context: C, props: P) => unknown {
  if (!ENABLED && !queryProfiler.ENABLED) return chainAction;
  return async (context, props) => {
    const body = async () => {
      const entry = ENABLED ? ensureEntry(context) : null;
      if (ENABLED) patchLineClient(context.client);
      const runChain = async () => {
        try {
          // The bot's `chain()` is a builder, not a runner: it returns the
          // first bound action and run() drives the dialog loop. Replicate
          // that loop here so this finally observes the real total.
          let nextDialog: unknown = await chainAction(context, props);
          while (typeof nextDialog === "function") {
            nextDialog = await Reflect.apply(nextDialog, undefined, [context, {}]);
          }
          return nextDialog;
        } finally {
          const label = getEventLabel(context);
          if (entry) {
            const total = performance.now() - entry.start;
            const stagesSum = entry.stages.reduce((sum, [, d]) => sum + d, 0);
            const unaccounted = total - stagesSum;
            if (total >= SLOW_TOTAL_MS) {
              const breakdown = entry.stages
                .filter(([, d]) => d >= STAGE_REPORT_THRESHOLD_MS)
                .map(([n, d]) => `${n}=${d.toFixed(0)}`)
                .join(" ");
              const stepsBreakdown =
                entry.steps.length > 0
                  ? " | steps: " +
                    entry.steps
                      .filter(([, d]) => d >= STAGE_REPORT_THRESHOLD_MS)
                      .map(([n, d]) => `${n}=${d.toFixed(0)}`)
                      .join(" ")
                  : "";
              DefaultLogger.info(
                `[timing] total=${total.toFixed(0)}ms unaccounted=${unaccounted.toFixed(0)}ms event=${label} | ${breakdown}${stepsBreakdown}`
              );
            }
          }
          queryProfiler.emitSummary(label);
        }
      };
      return entry ? timingAls.run({ entry }, runChain) : runChain();
    };
    return queryProfiler.ENABLED ? queryProfiler.run(body) : body();
  };
}

/** Logs the slow LINE calls of `client`; a client is patched once. */
export function patchLineClient(client: unknown): void {
  if (!ENABLED || typeof client !== "object" || client === null) return;
  if (patchedClients.has(client)) return;
  patchedClients.add(client);

  for (const methodName of ["replyMessage", "pushMessage", "multicast", "broadcast"]) {
    const original: unknown = Reflect.get(client, methodName);
    if (typeof original !== "function") continue;
    Reflect.set(client, methodName, async function (this: unknown, ...args: unknown[]) {
      const start = performance.now();
      try {
        const result: unknown = await Reflect.apply(original, this, args);
        return result;
      } finally {
        const dur = performance.now() - start;
        if (dur >= SLOW_API_MS) {
          DefaultLogger.info(`[timing] line-api=${methodName} dur=${dur.toFixed(0)}ms`);
        }
      }
    });
  }
}
