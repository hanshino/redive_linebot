import axios from "axios";
import { webhook } from "../../src/util/discord";

jest.mock("axios", () => ({
  __esModule: true,
  default: { post: jest.fn(() => Promise.resolve({})) },
}));

jest.unmock("../../src/util/discord");

beforeEach(() => jest.clearAllMocks());

describe("discord webhook guard", () => {
  it.each([
    "https://discord.com/api/webhooks/123/abc-DEF_9",
    "https://discordapp.com/api/webhooks/1/x",
    "https://canary.discord.com/api/webhooks/1/x",
  ])("accepts %s", url => {
    expect(webhook.isValid(url)).toBe(true);
  });

  it.each([
    "http://discord.com/api/webhooks/1/x",
    "https://evil.com/api/webhooks/1/x",
    "https://discord.com.evil.com/api/webhooks/1/x",
    "https://discord.com/api/webhooks/1/x?redirect=1",
    "http://169.254.169.254/latest/meta-data",
    undefined,
  ])("rejects %s", url => {
    expect(webhook.isValid(url)).toBe(false);
  });

  it("never posts to a non-Discord URL", async () => {
    await expect(webhook.test("http://127.0.0.1:9527/api/admin")).resolves.toBe(false);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("posts to a valid webhook", async () => {
    await expect(webhook.test("https://discord.com/api/webhooks/1/x")).resolves.toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
});
