import { EVENT_SCHEMA } from "../conversationLog";
import { createGeminiClient } from "../geminiClient";

const promptContext = {
  targetMessage: { schema: EVENT_SCHEMA, id: "m1", role: "human", text: "嗨" },
  contextMessages: [],
  isPrivate: false,
};

afterEach(() => jest.restoreAllMocks());

function setup() {
  const generateContent = jest.fn().mockResolvedValue({ text: "布丁：嗨" });
  return {
    generateContent,
    client: createGeminiClient({ genAI: { models: { generateContent } } }),
  };
}

test("gives the cleaned reply", async () => {
  const { client } = setup();

  await expect(client.generateReply(promptContext)).resolves.toBe("嗨");
});

test("asks once more when the first attempt times out", async () => {
  jest.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
  const { client, generateContent } = setup();
  generateContent.mockRejectedValueOnce(new Error("aborted"));

  await expect(client.generateReply(promptContext)).resolves.toBe("嗨");
  expect(generateContent).toHaveBeenCalledTimes(2);
});

test("gives up when both attempts time out", async () => {
  jest.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
  const { client, generateContent } = setup();
  generateContent.mockRejectedValue(new Error("aborted"));

  await expect(client.generateReply(promptContext)).rejects.toThrow("aborted");
  expect(generateContent).toHaveBeenCalledTimes(2);
});

test("does not ask again after another failure", async () => {
  const { client, generateContent } = setup();
  generateContent.mockRejectedValue(new Error("quota"));

  await expect(client.generateReply(promptContext)).rejects.toThrow("quota");
  expect(generateContent).toHaveBeenCalledTimes(1);
});
