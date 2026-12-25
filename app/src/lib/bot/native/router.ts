import type { LineContext, LineEvent } from "./context";

/**
 * A command, a middleware or a whole chain. Each declares only what it uses of the context and
 * the props, so all this module knows is that it takes both: it is called through Reflect.
 * An action that returns a function passes the event on to it (see `run`).
 */
export type BotAction = (context: never, props: never) => unknown;
/** An action that already holds its context and props. */
export type BoundAction = (...late: unknown[]) => unknown;
/** Whether a route matches. An object that matches is merged into the props of the action. */
export type Predicate = (context: LineContext) => unknown;

export interface Route {
  predicate: Predicate;
  action: BotAction;
}

function bindAction(action: BotAction, context: unknown, props: object): BoundAction {
  return (...late) => {
    const result: unknown = Reflect.apply(action, undefined, [context, props, ...late]);
    return result;
  };
}

export function chain(
  actions: readonly BotAction[]
): (context: unknown, props?: object) => BoundAction | undefined {
  const stack = actions;
  if (!Array.isArray(actions)) throw new TypeError("Chain stack must be an array!");
  for (const action of stack) {
    if (typeof action !== "function") throw new TypeError("Chain must be composed of actions!");
  }
  return function Chain(context, props = {}) {
    let next: BoundAction | undefined;
    for (const [index, action] of [...stack].reverse().entries()) {
      next = bindAction(action, context, index === 0 ? { ...props } : { ...props, next });
    }
    return next;
  };
}

/** `action` with its props fixed: what the caller passes as props comes after them. */
export function withProps(
  action: BotAction,
  props: object
): (context: unknown, ...late: unknown[]) => unknown {
  Object.freeze(props);
  function actionWithProps(this: unknown, context: unknown, ...late: unknown[]): unknown {
    const result: unknown = Reflect.apply(action, this, [context, props, ...late]);
    return result;
  }
  Object.defineProperty(actionWithProps, "name", {
    value: action.name === "" ? "Anonymous" : action.name,
  });
  return actionWithProps;
}

export function router(
  routes: readonly Route[]
): (context: LineContext, props?: { next?: unknown }) => Promise<unknown> {
  return async function Router(context, props = {}) {
    for (const { predicate, action } of routes) {
      const match = await predicate(context);
      const isMatch = Boolean(match);
      if (isMatch) {
        return bindAction(action, context, {
          ...props,
          ...(typeof match === "object" ? match : {}),
        });
      }
    }
    return props.next;
  };
}

export function route(pattern: "*" | Predicate, action: BotAction): Route {
  return { predicate: pattern === "*" ? () => true : pattern, action };
}

/** @param pattern the exact text ("*" for any), one of several texts, or an expression to match */
export function text(pattern: string | RegExp | readonly string[], action: BotAction): Route {
  if (typeof pattern === "string") {
    return route(
      pattern === "*" ? context => context.event.isText : context => context.event.text === pattern,
      action
    );
  }
  if (pattern instanceof RegExp) {
    return route(context => {
      // Non-text is matched as "null", and the capture metadata and lastIndex are exec's own.
      const match = pattern.exec(String(context.event.text));
      return match ? { match } : false;
    }, action);
  }
  if (Array.isArray(pattern)) {
    const texts: readonly unknown[] = pattern;
    return route(context => texts.includes(context.event.text), action);
  }
  return route(() => false, action);
}

type EventFlag = Extract<keyof LineEvent, `is${string}`>;

const isLine = (context: LineContext): boolean => context.platform === "line";

const onLine = (action: BotAction): Route => route(isLine, action);

const onEvent =
  (flag: EventFlag) =>
  (action: BotAction): Route =>
    route(context => isLine(context) && context.event[flag], action);

export const line = Object.assign(onLine, {
  any: onLine,
  message: onEvent("isMessage"),
  follow: onEvent("isFollow"),
  unfollow: onEvent("isUnfollow"),
  join: onEvent("isJoin"),
  leave: onEvent("isLeave"),
  memberJoined: onEvent("isMemberJoined"),
  memberLeft: onEvent("isMemberLeft"),
});

/** Runs an action, then every action it passes the event on to. */
export async function run(
  action: BotAction,
  context: unknown,
  props: object = {}
): Promise<unknown> {
  let result: unknown = await Reflect.apply(action, undefined, [context, props]);
  while (typeof result === "function") {
    result = await Reflect.apply(result, undefined, [context, {}]);
  }
  return result;
}
