import { run } from "../../../lib/bot";
import { interactWithBot, Nothing } from "../ConversationController";
import * as OpenaiController from "../OpenaiController";

// The setup mocks the bot; this tests its routes.
jest.mock("../../../lib/bot", (): unknown => jest.requireActual("../../../lib/bot"));
jest.mock("../OpenaiController", () => ({ answerMention: jest.fn(), chatPrivately: jest.fn() }));

const answerMention = jest.mocked(OpenaiController.answerMention);
const chatPrivately = jest.mocked(OpenaiController.chatPrivately);

async function say(text: string, mentioned = true) {
  const context = {
    platform: "line",
    event: {
      isText: true,
      text: `@布丁 ${text}`,
      message: {
        text: `@布丁 ${text}`,
        mention: { mentionees: mentioned ? [{ isSelf: true, index: 0, length: 3 }] : [] },
      },
      source: { type: "group", groupId: "G1", userId: "U1" },
    },
    replyText: jest.fn(),
  };
  const next = jest.fn();
  await run(interactWithBot, context, { next });
  return { context, next };
}

beforeEach(() => jest.clearAllMocks());

test("a bare 你好 gets the set greeting", async () => {
  const { context } = await say("你好！");

  expect(context.replyText).toHaveBeenCalledWith("你好啊！");
  expect(answerMention).not.toHaveBeenCalled();
});

test("a question that starts with 你好 goes to the AI", async () => {
  const { context } = await say("你好，世界王怎麼打");

  expect(context.replyText).not.toHaveBeenCalled();
  expect(answerMention).toHaveBeenCalledTimes(1);
});

test("a mention without words goes to the AI", async () => {
  await say("");

  expect(answerMention).toHaveBeenCalledTimes(1);
});

test("a message that does not mention the bot is passed on", async () => {
  const { next } = await say("你好", false);

  expect(next).toHaveBeenCalledTimes(1);
});

describe("Nothing", () => {
  function makeContext({ type = "user", isText = true } = {}) {
    return {
      platform: "line",
      event: {
        isText,
        message: { id: "m1", text: "好無聊" },
        source: { type, userId: "U1" },
      },
      replyText: jest.fn(),
      onReplySent: jest.fn(),
    };
  }

  test("a private text that is no command is a chat", async () => {
    chatPrivately.mockResolvedValue(true);
    const context = makeContext();

    await Nothing(context);

    expect(chatPrivately).toHaveBeenCalledWith(context);
    expect(context.replyText).not.toHaveBeenCalled();
  });

  test("says there is no such command when the AI stays silent", async () => {
    chatPrivately.mockResolvedValue(false);
    const context = makeContext();

    await Nothing(context);

    expect(context.replyText).toHaveBeenCalledWith(expect.stringContaining("#使用說明"));
  });

  test("a sticker does not reach the AI", async () => {
    const context = makeContext({ isText: false });

    await Nothing(context);

    expect(chatPrivately).not.toHaveBeenCalled();
    expect(context.replyText).toHaveBeenCalledTimes(1);
  });

  test("stays silent in a group", async () => {
    const context = makeContext({ type: "group" });

    await Nothing(context);

    expect(chatPrivately).not.toHaveBeenCalled();
    expect(context.replyText).not.toHaveBeenCalled();
  });
});
