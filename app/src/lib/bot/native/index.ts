import { createRequire } from "node:module";
import type { Express } from "express";
import type * as Redis from "../../../util/redis";
import { getClient, type LineClient } from "./client";
import type * as Server from "./server";
import type { WebhookOptions, WebhookReceiver } from "./server";
import type * as StateStoreModule from "./state-store";
import type { StateStore } from "./state-store";

export { Context, LineContext } from "./context";
export { chain, line, route, router, run, text, withProps } from "./router";
export type { BotAction, Route } from "./router";
export { getClient };

// util/redis connects as soon as it is loaded, and the worker only wants getClient from here. So
// the webhook side is loaded on its first use, synchronously: mountWebhook runs at boot.
const load = createRequire(__filename);

let stateStore: StateStore | undefined;
function getStateStore(): StateStore {
  if (!stateStore) {
    const { createStateStore } = load("./state-store") as typeof StateStoreModule;
    const { redis } = load("../../../util/redis") as typeof Redis;
    stateStore = createStateStore({ redis });
  }
  return stateStore;
}

/** @returns how many keys were deleted, once the events of the group already queued are done */
export function clearLineSession(groupId: string): Promise<number> {
  // Queue-external invalidation boundary (Express API); same-source handler calls reject STATE_REENTRANT.
  const store = getStateStore();
  const source = { type: "group", groupId };
  return store.runSerial(source, () => store.destroy(source));
}

export function mountWebhook(
  server: Express,
  options: Omit<WebhookOptions, "client" | "store"> & { client?: LineClient }
): WebhookReceiver {
  const { mountWebhook: mount } = load("./server") as typeof Server;
  return mount(server, {
    ...options,
    client: options.client ?? getClient("line"),
    store: getStateStore(),
  });
}
