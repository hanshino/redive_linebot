import { EventEmitter } from "node:events";

// What the bot shows the admins live. The bot publishes here and router/socket forwards it, so the
// bot chain does not load the HTTP server.
const events = new EventEmitter();
const LINE_EVENT = "line-event";

export function publishLineEvent(event: object): void {
  events.emit(LINE_EVENT, event);
}

export function onLineEvent(listener: (event: object) => void): void {
  events.on(LINE_EVENT, listener);
}
