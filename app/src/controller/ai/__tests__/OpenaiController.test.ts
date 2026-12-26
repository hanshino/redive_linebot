import * as OpenaiController from "../OpenaiController";
import { redis as redisClient } from "../../../util/redis";

const mockGenerateContent = jest.fn();

jest.mock("@google/genai", () => ({
  GoogleGenAI: jest.fn(() => ({
    models: {
      // Called late: the client is created while the imports load, before the const above exists.
      generateContent: (request: unknown): unknown => mockGenerateContent(request),
    },
  })),
}));

const redis = jest.mocked(redisClient);

/** The conversation event the given rPush call added to the transcript. */
function pushedEvent(call: number): unknown {
  const elements = redis.rPush.mock.calls[call]?.[1];
  return JSON.parse(String(elements?.[0]));
}

function makeTextContext(text: string, source: { type: string } = { type: "group" }) {
  const listeners: ((messageIds: string[]) => Promise<void>)[] = [];
  return {
    event: {
      isText: true,
      message: {
        id: "m1",
        text,
        quotedMessageId: "m0",
        mention: { mentionees: [{ isSelf: true, index: 0, length: 4 }] },
      },
      source: { groupId: "G1", userId: "U1", ...source },
    },
    state: { userDatas: { U1: { displayName: "Alice" } } },
    replyText: jest.fn().mockResolvedValue(undefined),
    onReplySent: (listener: (messageIds: string[]) => Promise<void>): void => {
      listeners.push(listener);
    },
    /** LINE accepts the reply. */
    sent: async (...messageIds: string[]): Promise<void> => {
      for (const listener of listeners) await listener(messageIds);
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGenerateContent.mockResolvedValue({ text: "布丁：可以啊，先把狀況丟來吶諾" });
});

describe("answerMention", () => {
  it("replies with the model's answer and records it under the id LINE gave it", async () => {
    const context = makeTextContext("@bot 救命");

    await OpenaiController.answerMention(context);

    const [request] = mockGenerateContent.mock.calls[0];
    expect(JSON.stringify(request.contents)).toContain("Alice（回覆一則你看不到的訊息）：救命");
    expect(context.replyText).toHaveBeenCalledWith("可以啊，先把狀況丟來吶諾");
    expect(redis.rPush).not.toHaveBeenCalled();

    await context.sent("m2");

    expect(redis.rPush.mock.calls[0]?.[0]).toBe("group:session:G1");
    expect(pushedEvent(0)).toMatchObject({
      id: "m2",
      role: "self",
      text: "可以啊，先把狀況丟來吶諾",
    });
  });

  it("answers but records nothing when the model fails", async () => {
    mockGenerateContent.mockRejectedValue(new Error("down"));
    const context = makeTextContext("@bot 救命");

    await OpenaiController.answerMention(context);
    await context.sent("m2");

    expect(context.replyText).toHaveBeenCalledTimes(1);
    expect(redis.rPush).not.toHaveBeenCalled();
  });
});

describe("chatPrivately", () => {
  const privateChat = (text: string) => makeTextContext(text, { type: "user" });

  it("answers, tells where the chat goes the first time, and records both sides", async () => {
    const context = privateChat("好無聊");

    await expect(OpenaiController.chatPrivately(context)).resolves.toBe(true);
    await context.sent("m2", "m3");

    expect(context.replyText.mock.calls).toEqual([
      ["可以啊，先把狀況丟來吶諾"],
      [expect.stringContaining("Google")],
    ]);
    expect(redis.rPush.mock.calls[0]?.[0]).toBe("group:session:U1");
    expect(pushedEvent(0)).toMatchObject({ id: "m1", role: "human", text: "好無聊" });
    expect(pushedEvent(1)).toMatchObject({ id: "m2", role: "self" });
  });

  it("does not repeat where the chat goes", async () => {
    redis.set.mockResolvedValueOnce(null);
    const context = privateChat("好無聊");

    await OpenaiController.chatPrivately(context);

    expect(context.replyText).toHaveBeenCalledTimes(1);
  });

  it("gives false when the player's replies are used up and they were told", async () => {
    redis.get.mockResolvedValueOnce("11");
    const context = privateChat("好無聊");

    await expect(OpenaiController.chatPrivately(context)).resolves.toBe(false);
    expect(context.replyText).not.toHaveBeenCalled();
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});

describe("recordSession", () => {
  it("records a group message and passes it on", async () => {
    const result = await OpenaiController.recordSession(makeTextContext("#世界王"), {
      next: "NEXT",
    });

    expect(result).toBe("NEXT");
    expect(pushedEvent(0)).toMatchObject({
      id: "m1",
      role: "human",
      speakerId: "U1",
      speakerName: "Alice",
      text: "#世界王",
      quotedMessageId: "m0",
    });
  });

  it("does not record what is typed in a private chat, commands included", async () => {
    const context = makeTextContext("#我的狀態", { type: "user" });

    await expect(OpenaiController.recordSession(context, { next: "NEXT" })).resolves.toBe("NEXT");
    expect(redis.rPush).not.toHaveBeenCalled();
  });

  it("passes the message on when Redis fails", async () => {
    redis.rPush.mockRejectedValueOnce(new Error("redis down"));

    await expect(
      OpenaiController.recordSession(makeTextContext("#世界王"), { next: "NEXT" })
    ).resolves.toBe("NEXT");
  });
});
