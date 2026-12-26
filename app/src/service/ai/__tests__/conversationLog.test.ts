import {
  createConversationLog,
  EVENT_SCHEMA,
  MAX_CONTEXT_LENGTH,
  parseEvent,
  selectContext,
  truncate,
  type ConversationEvent,
} from "../conversationLog";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const minutesAgo = (minutes: number): string => new Date(NOW - minutes * 60_000).toISOString();

function event(id: string, fields: Partial<ConversationEvent> = {}): ConversationEvent {
  return {
    schema: EVENT_SCHEMA,
    id,
    role: "human",
    text: "嗨",
    timestamp: minutesAgo(1),
    ...fields,
  };
}

function makeRedis() {
  return {
    rPush: jest.fn().mockResolvedValue(1),
    lTrim: jest.fn().mockResolvedValue("OK"),
    expire: jest.fn().mockResolvedValue(1),
    lRange: jest.fn().mockResolvedValue([]),
    del: jest.fn().mockResolvedValue(1),
  };
}

describe("createConversationLog", () => {
  it("keeps who said it, when, and what it replies to, for three hours", async () => {
    const redis = makeRedis();

    await createConversationLog({ redisClient: redis }).recordHumanMessage("G1", {
      id: "m2",
      speakerId: "U1",
      speakerName: "Alice",
      text: "救命",
      quotedMessageId: "m1",
    });

    expect(redis.rPush.mock.calls[0][0]).toBe("group:session:G1");
    expect(JSON.parse(redis.rPush.mock.calls[0][1][0])).toEqual({
      schema: EVENT_SCHEMA,
      id: "m2",
      role: "human",
      speakerId: "U1",
      speakerName: "Alice",
      text: "救命",
      quotedMessageId: "m1",
      timestamp: expect.any(String),
    });
    expect(redis.lTrim).toHaveBeenCalledWith("group:session:G1", -51, -1);
    expect(redis.expire).toHaveBeenCalledWith("group:session:G1", 10_800);
  });

  it("shortens a long message instead of dropping it", async () => {
    const redis = makeRedis();

    await createConversationLog({ redisClient: redis }).recordHumanMessage("G1", {
      id: "m1",
      text: "長".repeat(500),
    });

    expect(JSON.parse(redis.rPush.mock.calls[0][1][0]).text).toBe(`${"長".repeat(199)}…`);
  });

  it("reads back the events and skips what is not one", async () => {
    const redis = makeRedis();
    redis.lRange.mockResolvedValue([JSON.stringify(event("m1")), "Alice：舊格式", "{}"]);

    const events = await createConversationLog({ redisClient: redis }).getRecentMessages("G1");

    expect(events).toEqual([event("m1")]);
  });
});

describe("selectContext", () => {
  const ids = (events: readonly ConversationEvent[]): string[] => events.map(({ id }) => id);

  it("gives what came before the message being answered, not after it", () => {
    const events = [event("a"), event("b"), event("target"), event("later")];

    expect(ids(selectContext(events, "target", NOW))).toEqual(["a", "b"]);
  });

  it("gives everything when the message being answered was not recorded", () => {
    expect(ids(selectContext([event("a"), event("b")], "target", NOW))).toEqual(["a", "b"]);
  });

  it("leaves out what is older than three hours", () => {
    const events = [
      event("old", { timestamp: minutesAgo(181) }),
      event("recent", { timestamp: minutesAgo(179) }),
    ];

    expect(ids(selectContext(events, "target", NOW))).toEqual(["recent"]);
  });

  it("keeps the latest 50 messages", () => {
    const events = Array.from({ length: 60 }, (_, index) => event(String(index)));

    const selected = ids(selectContext(events, "target", NOW));

    expect(selected).toHaveLength(50);
    expect(selected[0]).toBe("10");
  });

  it("keeps the latest messages that fit the length", () => {
    const text = "長".repeat(MAX_CONTEXT_LENGTH / 2);
    const events = [event("a", { text }), event("b", { text }), event("c", { text })];

    expect(ids(selectContext(events, "target", NOW))).toEqual(["b", "c"]);
  });
});

test("truncate does not cut an emoji in half", () => {
  expect(truncate("😀😀😀", 2)).toBe("😀…");
  expect(truncate("😀😀", 2)).toBe("😀😀");
});

test("parseEvent refuses an event with a field of the wrong type", () => {
  expect(parseEvent(JSON.stringify({ ...event("m1"), speakerName: 1 }))).toBeNull();
});
