import cloneDeep from "lodash/cloneDeep";
import type { LineClient } from "./client";

/** What the bot middleware adds to the source of an event: the user row id and cached profiles. */
interface SourceExtras {
  id?: number | string;
  displayName?: string | null;
  pictureUrl?: string | null;
}

/** Where an event comes from. The state store refuses a source without the id of its type. */
export type LineSource = SourceExtras &
  (
    | { type: "user"; userId: string }
    | { type: "group"; groupId: string; userId?: string }
    | { type: "room"; roomId: string; userId?: string }
  );

export interface LineMentionee {
  type: string;
  index: number;
  length: number;
  userId?: string;
  isSelf?: boolean;
}

export interface LineMessage {
  id: string;
  type: string;
  text?: string;
  mention?: { mentionees: LineMentionee[] };
  quoteToken?: string;
  quotedMessageId?: string;
}

export interface LineMembers {
  members: { type: string; userId: string }[];
}

/** A webhook event as LINE sends it, reduced to the fields the bot reads. */
export interface RawLineEvent {
  type: string;
  timestamp?: number;
  replyToken?: string | undefined;
  source?: LineSource;
  message?: LineMessage;
  postback?: { data: string };
  joined?: LineMembers;
  left?: LineMembers;
}

/** The session state of one chat. It is whatever the bot stored last, so each reader checks it. */
export type BotState = Record<string, unknown>;

export interface BotLogger {
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface BotSession {
  id: string;
  _state: BotState;
}

export class LineEvent {
  /** The bot middleware rewrites this event in place: an alias's text, the enriched source. */
  public _rawEvent: RawLineEvent;
  private readonly _destination: string | undefined;

  public constructor(rawEvent: RawLineEvent, options: { destination?: string | undefined } = {}) {
    this._rawEvent = rawEvent;
    this._destination = options.destination;
  }

  public get rawEvent(): RawLineEvent {
    return this._rawEvent;
  }

  public get timestamp(): number | undefined {
    return this._rawEvent.timestamp;
  }

  public get destination(): string | null {
    return this._destination === undefined || this._destination === "" ? null : this._destination;
  }

  public get replyToken(): string | null | undefined {
    return "replyToken" in this._rawEvent ? this._rawEvent.replyToken : null;
  }

  public get source(): LineSource | null {
    return this._rawEvent.source ?? null;
  }

  public get isMessage(): boolean {
    return this._rawEvent.type === "message";
  }

  public get message(): LineMessage | null {
    return this._rawEvent.message ?? null;
  }

  public get isText(): boolean {
    if (!this.isMessage) return false;
    if (!this.message) throw new TypeError("A message event has no message");
    return this.message.type === "text";
  }

  public get text(): string | null | undefined {
    return this.isText ? this.message?.text : null;
  }

  public get isPostback(): boolean {
    return this._rawEvent.type === "postback";
  }

  public get postback(): { data: string } | null {
    return this._rawEvent.postback ?? null;
  }

  public get isPayload(): boolean {
    return this.isPostback;
  }

  public get payload(): string | null {
    if (!this.isPayload) return null;
    if (!this.postback) throw new TypeError("A postback event has no postback");
    return this.postback.data;
  }

  public get isFollow(): boolean {
    return this._rawEvent.type === "follow";
  }

  public get follow(): LineSource | null {
    return this.isFollow ? this.source : null;
  }

  public get isUnfollow(): boolean {
    return this._rawEvent.type === "unfollow";
  }

  public get unfollow(): LineSource | null {
    return this.isUnfollow ? this.source : null;
  }

  public get isJoin(): boolean {
    return this._rawEvent.type === "join";
  }

  public get join(): LineSource | null {
    return this.isJoin ? this.source : null;
  }

  public get isLeave(): boolean {
    return this._rawEvent.type === "leave";
  }

  public get leave(): LineSource | null {
    return this.isLeave ? this.source : null;
  }

  public get isMemberJoined(): boolean {
    return this._rawEvent.type === "memberJoined";
  }

  public get memberJoined(): LineMembers | null {
    return this._rawEvent.joined ?? null;
  }

  public get isMemberLeft(): boolean {
    return this._rawEvent.type === "memberLeft";
  }

  public get memberLeft(): LineMembers | null {
    return this._rawEvent.left ?? null;
  }
}

export interface ContextOptions {
  client: LineClient;
  event: LineEvent;
  /** Without a stored `_state` the session starts from `initialState`. */
  session?: { id: string; _state?: BotState | null | undefined } | null;
  initialState?: BotState | undefined;
  logger?: BotLogger | undefined;
}

export class Context {
  public isSessionWritten = false;
  protected readonly _client: LineClient;
  protected readonly _event: LineEvent;
  private readonly _session: BotSession | null;
  private readonly _initialState: BotState;
  private readonly _logger: BotLogger;
  private _isHandled: boolean | null = null;

  public constructor({ client, event, session, initialState, logger = console }: ContextOptions) {
    this._client = client;
    this._event = event;
    this._initialState = initialState ?? {};
    this._logger = logger;
    this._session = session
      ? {
          id: session.id,
          _state:
            typeof session._state === "object" && session._state !== null
              ? session._state
              : cloneDeep(this._initialState),
        }
      : null;
  }

  public get client(): LineClient {
    return this._client;
  }

  public get event(): LineEvent {
    return this._event;
  }

  public get session(): BotSession | null {
    return this._session;
  }

  public get state(): BotState {
    if (this._session) return this._session._state;
    this._logger.warn(
      "state: is not accessible in context without session. Falling back to an empty object."
    );
    return {};
  }

  public getState(): BotState {
    return this.state;
  }

  public setState(patch: object): void {
    if (!this._session) {
      this._logger.warn("setState: should not be called in context without session");
      return;
    }
    this._warnIfWritten("setState");
    this._session._state = { ...this._session._state, ...patch };
  }

  public resetState(): void {
    if (!this._session) {
      this._logger.warn("resetState: should not be called in context without session");
      return;
    }
    this._warnIfWritten("resetState");
    this._session._state = cloneDeep(this._initialState);
  }

  public get isHandled(): boolean | null {
    return this._isHandled;
  }

  public setAsHandled(handled = true): void {
    this._isHandled = handled;
  }

  public setAsNotHandled(): void {
    this.setAsHandled(false);
  }

  public emitError(error: unknown): void {
    this._logger.error(error);
  }

  private _warnIfWritten(method: string): void {
    if (this.isSessionWritten) {
      this._logger.warn(
        `Calling \`context.${method}\` after session has been written. Some changes to state will not be saved.\nDid you forget to await any async function?`
      );
    }
  }
}

export interface LineContextOptions {
  client: LineClient;
  rawEvent: RawLineEvent;
  destination?: string | undefined;
  state?: BotState | null | undefined;
  initialState?: BotState | undefined;
  logger?: BotLogger | undefined;
}

/** What a reply gives back: nothing while replies are batched, LINE's answer after that. */
export type ReplyResult = Promise<unknown> | undefined;

function sentMessageIds(response: unknown): string[] {
  if (typeof response !== "object" || response === null || !("sentMessages" in response)) return [];
  const { sentMessages } = response;
  if (!Array.isArray(sentMessages)) return [];
  return sentMessages.flatMap((message: unknown) =>
    typeof message === "object" &&
    message !== null &&
    "id" in message &&
    typeof message.id === "string"
      ? [message.id]
      : []
  );
}

export class LineContext extends Context {
  public readonly platform: string = "line";
  private _shouldBatch = true;
  private _isReplied = false;
  private readonly _replyMessages: object[] = [];
  private readonly _sentListeners: ((messageIds: string[]) => Promise<void>)[] = [];

  public constructor({
    client,
    rawEvent,
    destination,
    state,
    initialState,
    logger,
  }: LineContextOptions) {
    const event = new LineEvent(rawEvent, { destination });
    const { source } = event;
    const sourceId: unknown = source && Reflect.get(source, `${source.type}Id`);
    super({
      client,
      event,
      session: { id: `line:${String(sourceId)}`, _state: state },
      initialState,
      logger,
    });
  }

  public get isReplied(): boolean {
    return this._isReplied;
  }

  public reply(messages: readonly object[]): ReplyResult {
    if (this._isReplied) throw new Error("Can not reply event multiple times");
    if (this._shouldBatch) {
      this._replyMessages.push(...messages);
      return undefined;
    }
    this._isReplied = true;
    return this._client.reply(this._event.replyToken, messages);
  }

  public replyText(text: string, options?: object): ReplyResult {
    return this.reply([{ type: "text", text, ...options }]);
  }

  public replyFlex(altText: string, contents: object, options?: object): ReplyResult {
    return this.reply([{ type: "flex", altText, contents, ...options }]);
  }

  public replyImage(
    image: { originalContentUrl: string; previewImageUrl?: string },
    options?: object
  ): ReplyResult {
    const { originalContentUrl, previewImageUrl = "" } = image;
    return this.reply([
      {
        type: "image",
        originalContentUrl,
        previewImageUrl: previewImageUrl === "" ? originalContentUrl : previewImageUrl,
        ...options,
      },
    ]);
  }

  public sendText(text: string, options?: object): ReplyResult {
    return this.replyText(text, options);
  }

  /** Runs `listener` after the batched replies are sent, with the ids LINE gave them. */
  public onReplySent(listener: (messageIds: string[]) => Promise<void>): void {
    this._sentListeners.push(listener);
  }

  public async handlerDidEnd(): Promise<void> {
    if (!this._shouldBatch) return;
    this._shouldBatch = false;
    const { replyToken } = this._event;
    if (this._replyMessages.length === 0) return;
    if (replyToken === undefined || replyToken === null || replyToken === "") return;
    // Deliberate difference: let LINE reject >5 messages rather than truncate.
    // Preserve the contract: flushing does not set _isReplied or clear the queue.
    const response = await this._client.reply(replyToken, this._replyMessages);
    const messageIds = sentMessageIds(response);
    for (const listener of this._sentListeners) await listener(messageIds);
  }

  /** The profile of whoever caused the event; null when LINE does not say who that is. */
  public async getUserProfile(): Promise<object | null> {
    const { source } = this._event;
    if (source?.userId === undefined || source.userId === "") return null;
    switch (source.type) {
      case "group":
        return await this._client.getGroupMemberProfile(source.groupId, source.userId);
      case "room":
        return await this._client.getRoomMemberProfile(source.roomId, source.userId);
      case "user":
      default:
        return await this._client.getUserProfile(source.userId);
    }
  }
}
