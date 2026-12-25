import { redis } from "../../src/util/redis";
import { __testing } from "../../bin/EventDequeue";

const { handleChatExp } = __testing;

function groupTextEvent({
  userId = "Uaaa",
  groupId = "Gbbb",
  ts = 1700000000000,
  text = "hi",
} = {}) {
  return {
    source: { type: "group", userId, groupId },
    type: "message",
    message: { type: "text", text },
    timestamp: ts,
  };
}

describe("EventDequeue.handleChatExp", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(redis.get).mockResolvedValue(null);
    jest.mocked(redis.set).mockResolvedValue(null);
    jest.mocked(redis.lPush).mockResolvedValue(0);
  });

  it("ignores non-group events", async () => {
    await handleChatExp({
      source: { type: "user", userId: "Uaaa" },
      type: "message",
      message: { type: "text" },
      timestamp: 1700000000000,
    });
    expect(redis.lPush).not.toHaveBeenCalled();
  });

  it("ignores non-text messages", async () => {
    await handleChatExp({
      source: { type: "group", userId: "Uaaa", groupId: "Gbbb" },
      type: "message",
      message: { type: "sticker" },
      timestamp: 1700000000000,
    });
    expect(redis.lPush).not.toHaveBeenCalled();
  });

  it("ignores non-message events", async () => {
    await handleChatExp({
      source: { type: "group", userId: "Uaaa", groupId: "Gbbb" },
      type: "follow",
      timestamp: 1700000000000,
    });
    expect(redis.lPush).not.toHaveBeenCalled();
  });

  it("pushes new-shape payload with null timeSinceLastMsg on first message", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);

    await handleChatExp(groupTextEvent({ userId: "Uaaa", groupId: "Gbbb", ts: 1700000000000 }));

    const pushCall = jest.mocked(redis.lPush).mock.calls.find(c => c[0] === "chat:exp-queue");
    expect(pushCall).toBeDefined();
    const payload = JSON.parse(String(pushCall?.[1]));
    expect(payload).toEqual(
      expect.objectContaining({
        userId: "Uaaa",
        groupId: "Gbbb",
        ts: 1700000000000,
        timeSinceLastMsg: null,
      })
    );
    expect(typeof payload.groupCount).toBe("number");
  });

  it("computes timeSinceLastMsg from previous touch TS", async () => {
    jest.mocked(redis.get).mockImplementation(key => {
      if (key === "chat:last-message:Uaaa") return Promise.resolve("1699999997000");
      return Promise.resolve(null);
    });

    await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

    const pushCall = jest.mocked(redis.lPush).mock.calls.find(c => c[0] === "chat:exp-queue");
    const payload = JSON.parse(String(pushCall?.[1]));
    expect(payload.timeSinceLastMsg).toBe(3000);
  });

  // 48h: must exceed silence_burst's largest threshold (24h) so a long silence
  // stays distinguishable from an expired marker — see handleChatExp.
  it("sets chat:last-message:{userId} with 48h TTL", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);

    await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

    expect(redis.set).toHaveBeenCalledWith("chat:last-message:Uaaa", "1700000000000", {
      expiration: { type: "EX", value: 172800 },
    });
  });

  it("always updates touch TS even when timeSinceLastMsg < 1s", async () => {
    jest.mocked(redis.get).mockImplementation(key => {
      if (key === "chat:last-message:Uaaa") return Promise.resolve("1699999999500");
      return Promise.resolve(null);
    });

    await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

    expect(redis.set).toHaveBeenCalledWith("chat:last-message:Uaaa", "1700000000000", {
      expiration: { type: "EX", value: 172800 },
    });
  });

  describe("chat:exp-paused kill-switch", () => {
    it("short-circuits when flag is '1' — no touch TS, no XP push", async () => {
      jest
        .mocked(redis.get)
        .mockImplementation(key => Promise.resolve(key === "chat:exp-paused" ? "1" : null));

      await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

      expect(redis.set).not.toHaveBeenCalled();
      expect(redis.lPush).not.toHaveBeenCalled();
    });

    it("still records when flag is missing", async () => {
      jest.mocked(redis.get).mockResolvedValue(null);

      await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

      expect(redis.lPush).toHaveBeenCalledWith("chat:exp-queue", expect.any(String));
    });

    it("still records when flag is '0'", async () => {
      jest
        .mocked(redis.get)
        .mockImplementation(key => Promise.resolve(key === "chat:exp-paused" ? "0" : null));

      await handleChatExp(groupTextEvent({ userId: "Uaaa", ts: 1700000000000 }));

      expect(redis.lPush).toHaveBeenCalledWith("chat:exp-queue", expect.any(String));
    });
  });
});
