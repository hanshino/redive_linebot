import { AsyncLocalStorage } from "node:async_hooks";
import { redisKeys } from "../../../util/redisKeys";
import { fieldsOf } from "../../../util/requestBody";
import type { BotState } from "./context";

/** What the store uses of the Redis client. */
export interface StateRedis {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, options: { EX: number }) => Promise<unknown>;
  del: (key: string) => Promise<number>;
}

type LogLevel = "error" | "debug";

export interface StateStoreOptions {
  redis: StateRedis;
  ttlSeconds?: number;
  prefix?: string;
  logger?: Partial<Record<LogLevel, (...args: unknown[]) => void>>;
}

/** The state of each chat, and a queue per chat so that its events are handled one at a time. */
export interface StateStore {
  /** Throws a TypeError when `source` is not a LINE source with the id of its type. */
  sourceKey: (source: unknown) => string;
  read: (source: unknown) => Promise<BotState | null>;
  write: (source: unknown, state: BotState) => Promise<unknown>;
  destroy: (source: unknown) => Promise<number>;
  runSerial: <T>(source: unknown, task: () => T | Promise<T>) => Promise<T>;
  activeSourceCount: () => number;
  pendingTaskCount: () => number;
  drain: () => Promise<void>;
}

/** A task that is running, or was: work it left behind still carries its frame. */
interface Frame {
  key: string;
  active: boolean;
}

function isState(state: unknown): state is BotState {
  return state !== null && typeof state === "object" && !Array.isArray(state);
}

export function createStateStore({
  redis,
  ttlSeconds = 3600,
  prefix,
  logger = console,
}: StateStoreOptions): StateStore {
  // ponytail: single webhook process; horizontal replicas require a Redis-backed per-source queue/lock
  const queues = new Map<string, Promise<void>>();
  const depths = new Map<string, number>();
  const running = new AsyncLocalStorage<readonly Frame[]>();
  let pendingTasks = 0;

  function log(level: LogLevel, ...args: unknown[]): void {
    try {
      logger[level]?.(...args);
    } catch {
      // Logging must not change task results or prevent queue cleanup.
    }
  }

  function sourceKey(source: unknown): string {
    const fields = fieldsOf(source);
    const { type } = fields;
    if (type !== "user" && type !== "group" && type !== "room") {
      throw new TypeError("Unknown LINE source type");
    }
    const id = fields[`${type}Id`];
    if (typeof id !== "string" || id === "") {
      throw new TypeError(`Missing LINE ${type} ID`);
    }
    return redisKeys.botState(type, id, prefix);
  }

  async function read(source: unknown): Promise<BotState | null> {
    const key = sourceKey(source);
    const raw = await redis.get(key);
    if (raw === null) return null;
    try {
      const { version, state } = fieldsOf(JSON.parse(raw));
      if (version !== 1 || !isState(state)) throw new Error("Invalid state payload");
      return state;
    } catch {
      const error = Object.assign(new Error(`Corrupt native state at ${key}`), {
        code: "STATE_CORRUPT",
      });
      log("error", error);
      throw error;
    }
  }

  async function write(source: unknown, state: unknown): Promise<unknown> {
    const key = sourceKey(source);
    if (!isState(state)) throw new TypeError("State must be an object");
    const payload = JSON.stringify({ version: 1, state, lastActivity: Date.now() });
    return await redis.set(key, payload, { EX: ttlSeconds });
  }

  async function destroy(source: unknown): Promise<number> {
    return await redis.del(sourceKey(source));
  }

  function runSerial<T>(source: unknown, task: () => T | Promise<T>): Promise<T> {
    const key = sourceKey(source);
    const ancestors = running.getStore() ?? [];
    if (ancestors.some(frame => frame.active && frame.key === key)) {
      return Promise.reject(
        Object.assign(new Error("Cannot enqueue a source from inside its own state task"), {
          code: "STATE_REENTRANT",
        })
      );
    }
    const depth = (depths.get(key) ?? 0) + 1;
    depths.set(key, depth);
    pendingTasks++;
    if (depth > 1)
      log("debug", "Native state queue enqueued", { key, depth, pendingTaskCount: pendingTasks });
    const enqueuedAt = Date.now();
    const result = (queues.get(key) ?? Promise.resolve()).then(async () => {
      const startedAt = Date.now();
      const frame: Frame = { key, active: true };
      try {
        return await running.run([...ancestors.filter(parent => parent.active), frame], task);
      } finally {
        frame.active = false;
        log("debug", "Native state queue", {
          key,
          waitMs: startedAt - enqueuedAt,
          executionMs: Date.now() - startedAt,
          activeSourceCount: queues.size,
          pendingTaskCount: pendingTasks,
        });
      }
    });
    const cleanup = (): void => {
      pendingTasks--;
      const remaining = (depths.get(key) ?? 1) - 1;
      if (remaining > 0) depths.set(key, remaining);
      else depths.delete(key);
      if (queues.get(key) === settled) queues.delete(key);
    };
    const settled: Promise<void> = result.then(cleanup, cleanup);
    queues.set(key, settled);
    return result;
  }

  async function drain(): Promise<void> {
    while (queues.size > 0) await Promise.all(queues.values());
  }

  return {
    sourceKey,
    read,
    write,
    destroy,
    runSerial,
    activeSourceCount: () => queues.size,
    pendingTaskCount: () => pendingTasks,
    drain,
  };
}
