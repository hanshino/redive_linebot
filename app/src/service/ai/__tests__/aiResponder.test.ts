import {
  createAiResponder,
  EMPTY_MENTION_REPLY,
  ERROR_REPLY,
  limitedReply,
  QUOTA_REPLY,
  type ChatMessage,
} from "../aiResponder";
import { EVENT_SCHEMA, type ConversationEvent } from "../conversationLog";
import type { PromptContext } from "../geminiPrompt";
import type { Allowance } from "../replyAllowance";

function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "target",
    chatId: "G1",
    speakerId: "U1",
    speakerName: "Alice",
    text: "救命",
    quotedMessageId: undefined,
    isPrivate: false,
    ...overrides,
  };
}

const earlier: ConversationEvent = {
  schema: EVENT_SCHEMA,
  id: "earlier",
  role: "human",
  text: "舊訊息",
  timestamp: new Date().toISOString(),
};

function setup() {
  const conversationLog = {
    recordHumanMessage: jest.fn().mockResolvedValue(undefined),
    recordSelfReply: jest.fn().mockResolvedValue(undefined),
    getRecentMessages: jest
      .fn()
      .mockResolvedValue([earlier, { ...earlier, id: "target", text: "@布丁 救命" }]),
    reset: jest.fn().mockResolvedValue(undefined),
  };
  const generateReply = jest
    .fn<Promise<string>, [PromptContext]>()
    .mockResolvedValue("可以，先講狀況");
  const replyAllowance = {
    check: jest.fn<Promise<Allowance>, [string]>().mockResolvedValue({ allowed: true }),
    spend: jest.fn().mockResolvedValue(undefined),
  };
  const responder = createAiResponder({
    conversationLog,
    geminiClient: { generateReply },
    replyAllowance,
  });
  return { conversationLog, generateReply, replyAllowance, responder };
}

describe("respond", () => {
  it("asks the model with what was said before the mention", async () => {
    const { generateReply, responder } = setup();

    await expect(responder.respond(makeMessage())).resolves.toEqual({
      result: "reply",
      text: "可以，先講狀況",
    });

    expect(generateReply).toHaveBeenCalledWith({
      targetMessage: expect.objectContaining({ id: "target", speakerId: "U1", text: "救命" }),
      contextMessages: [earlier],
      isPrivate: false,
    });
  });

  it("answers a mention without words with a set line", async () => {
    const { generateReply, responder } = setup();

    await expect(responder.respond(makeMessage({ text: "" }))).resolves.toEqual({
      result: "empty",
      text: EMPTY_MENTION_REPLY,
    });
    expect(generateReply).not.toHaveBeenCalled();
  });

  it("asks the model about a mention without words that replies to a message", async () => {
    const { responder } = setup();

    const reply = await responder.respond(makeMessage({ text: "", quotedMessageId: "earlier" }));

    expect(reply.result).toBe("reply");
  });

  it("answers a long message, shortened", async () => {
    const { generateReply, responder } = setup();

    await responder.respond(makeMessage({ text: "長".repeat(3000) }));

    expect(generateReply.mock.calls[0]?.[0].targetMessage.text).toHaveLength(1000);
  });

  it.each([
    [
      "the quota is used up",
      Object.assign(new Error("quota"), { status: 429 }),
      "quota",
      QUOTA_REPLY,
    ],
    ["the model fails", new Error("timeout"), "error", ERROR_REPLY],
  ])("says so when %s", async (_case, error, result, text) => {
    const { generateReply, responder } = setup();
    generateReply.mockRejectedValue(error);

    await expect(responder.respond(makeMessage())).resolves.toEqual({ result, text });
  });

  it("says so when the model gives no text", async () => {
    const { generateReply, responder } = setup();
    generateReply.mockResolvedValue("");

    await expect(responder.respond(makeMessage())).resolves.toEqual({
      result: "error",
      text: ERROR_REPLY,
    });
  });

  it("spends one reply of the player for an answer, none for a failure", async () => {
    const { generateReply, replyAllowance, responder } = setup();

    await responder.respond(makeMessage());
    expect(replyAllowance.spend).toHaveBeenCalledWith("U1");

    generateReply.mockRejectedValue(new Error("down"));
    await responder.respond(makeMessage());
    expect(replyAllowance.spend).toHaveBeenCalledTimes(1);
  });

  it("says once when the player has replies again, then nothing", async () => {
    const { generateReply, replyAllowance, responder } = setup();
    const until = new Date("2026-12-27T13:05:00Z");
    replyAllowance.check.mockResolvedValueOnce({ allowed: false, until });
    replyAllowance.check.mockResolvedValueOnce({ allowed: false, until: null });

    await expect(responder.respond(makeMessage())).resolves.toEqual({
      result: "limited",
      text: limitedReply(until),
    });
    expect(limitedReply(until)).toContain("21:05");
    await expect(responder.respond(makeMessage())).resolves.toEqual({ result: "silent" });
    expect(generateReply).not.toHaveBeenCalled();
  });
});
