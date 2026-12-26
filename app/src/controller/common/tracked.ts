import { performance } from "node:perf_hooks";
import { run, text, type BotAction, type Route } from "../../lib/bot";
import * as umami from "../../util/umami";

type TrackedContext = Parameters<typeof umami.trackBot>[0];

/**
 * `action`, recorded in Umami as the event `name` each time it runs: whether it threw (`ok`) and
 * how long it took (`ms`). The names are listed in docs/analytics-events.md.
 */
export function tracked(name: string, action: BotAction): BotAction {
  const trackedAction = async (context: TrackedContext, props: object): Promise<unknown> => {
    const start = performance.now();
    let ok = false;
    try {
      const result = await run(action, context, props);
      ok = true;
      return result;
    } finally {
      umami.trackBot(context, name, { ok, ms: Math.round(performance.now() - start) });
    }
  };
  // As withProps does: the action keeps its name.
  Object.defineProperty(trackedAction, "name", { value: action.name });
  return trackedAction;
}

/** A text command. Every command a player can type is made with this, so that its use is counted. */
export function command(
  name: string,
  pattern: Parameters<typeof text>[0],
  action: BotAction
): Route {
  return text(pattern, tracked(name, action));
}
