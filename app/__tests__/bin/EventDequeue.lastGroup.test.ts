import { __testing } from "../../bin/EventDequeue";
import { redis } from "../../src/util/redis";

describe("EventDequeue.handleChatExp — chat:last-group tracking", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(redis.get).mockResolvedValue(null);
  });

  it("writes chat:last-group:{userId} with TTL 86400 for group text messages", async () => {
    const event = {
      type: "message",
      timestamp: 1700000000000,
      source: { type: "group", userId: "Uuser1", groupId: "Ggroup1" },
      message: { type: "text" },
    };
    await __testing.handleChatExp(event);

    const call = jest.mocked(redis.set).mock.calls.find(c => c[0] === "chat:last-group:Uuser1");
    expect(call).toBeDefined();
    expect(call?.[1]).toBe("Ggroup1");
    expect(call?.[2]).toEqual({ expiration: { type: "EX", value: 86400 } });
  });

  it("does NOT write chat:last-group for non-group messages", async () => {
    const event = {
      type: "message",
      timestamp: 1700000000000,
      source: { type: "user", userId: "Uuser1" },
      message: { type: "text" },
    };
    await __testing.handleChatExp(event);

    const call = jest
      .mocked(redis.set)
      .mock.calls.find(c => typeof c[0] === "string" && c[0].startsWith("chat:last-group:"));
    expect(call).toBeUndefined();
  });

  it("does NOT write chat:last-group for non-text group messages", async () => {
    const event = {
      type: "message",
      timestamp: 1700000000000,
      source: { type: "group", userId: "Uuser1", groupId: "Ggroup1" },
      message: { type: "sticker" },
    };
    await __testing.handleChatExp(event);

    const call = jest
      .mocked(redis.set)
      .mock.calls.find(c => typeof c[0] === "string" && c[0].startsWith("chat:last-group:"));
    expect(call).toBeUndefined();
  });

  it("keeps the existing chat:exp-queue lPush behavior", async () => {
    const event = {
      type: "message",
      timestamp: 1700000000000,
      source: { type: "group", userId: "Uuser1", groupId: "Ggroup1" },
      message: { type: "text" },
    };
    await __testing.handleChatExp(event);

    expect(redis.lPush).toHaveBeenCalled();
    const [key, payload] = jest.mocked(redis.lPush).mock.calls[0] ?? [];
    expect(key).toBe("chat:exp-queue");
    const parsed = JSON.parse(String(payload));
    expect(parsed.userId).toBe("Uuser1");
    expect(parsed.groupId).toBe("Ggroup1");
  });
});
