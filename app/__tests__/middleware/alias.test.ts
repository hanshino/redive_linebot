import { alias } from "../../src/middleware/alias";
import * as AliasService from "../../src/service/AliasService";

const next = Symbol("next");

function textContext(text: string) {
  const message = { text };
  return { event: { isText: true, message, _rawEvent: { message } } };
}

describe("alias middleware", () => {
  beforeEach(() => {
    jest.spyOn(AliasService, "currentAliases").mockResolvedValue([
      { alias: "抽", command: "#抽" },
      { alias: "抽卡", command: "#消耗抽" },
    ]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["抽 十次", "#抽 十次"],
    ["抽卡 十次", "#消耗抽 十次"],
    ["你好", "你好"],
  ])("turns %s into %s", async (text, expected) => {
    const context = textContext(text);

    await expect(alias(context, { next })).resolves.toBe(next);
    expect(context.event.message.text).toBe(expected);
  });
});
