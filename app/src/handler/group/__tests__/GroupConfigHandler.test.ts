import type { Request, Response } from "express";
import * as GroupConfigServiceModule from "../../../service/group/GroupConfigService";
import * as discord from "../../../util/discord";
import * as GroupConfig from "../GroupConfigHandler";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../service/group/GroupConfigService", () => ({
  setDiscordWebhook: jest.fn().mockResolvedValue(1),
  fetchConfig: jest.fn().mockResolvedValue({ Gacha: "Y" }),
  getDiscordWebhook: jest.fn().mockResolvedValue("https://discord.com/api/webhooks/42/secret"),
  getWelcomeMessage: jest.fn().mockResolvedValue(""),
  getSender: jest.fn().mockResolvedValue({}),
}));

const GroupConfigService = jest.mocked(GroupConfigServiceModule);

const groupId = "C" + "a".repeat(32);

function mockRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

beforeEach(() => jest.clearAllMocks());

describe("discord.webhook.isValid", () => {
  it.each([
    "https://discord.com/api/webhooks/123/abc-DEF_9",
    "https://discordapp.com/api/webhooks/123/abc",
    "https://ptb.discord.com/api/webhooks/123/abc",
  ])("accepts %s", url => {
    expect(discord.webhook.isValid(url)).toBe(true);
  });

  it.each([
    "https://discord.com/api/webhooks/123/****",
    "http://discord.com/api/webhooks/123/abc",
    "https://evil.example/api/webhooks/123/abc",
    "https://discord.com/api/webhooks/123/abc/extra",
    "",
    null,
    42,
  ])("rejects %s", url => {
    expect(discord.webhook.isValid(url)).toBe(false);
  });
});

describe("setDiscordWebhook", () => {
  it("refuses the masked value instead of saving it", async () => {
    const res = mockRes();
    await GroupConfig.setDiscordWebhook(
      partial<Request>({
        params: { groupId },
        body: { webhook: "https://discord.com/api/webhooks/42/****" },
      }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(GroupConfigService.setDiscordWebhook).not.toHaveBeenCalled();
    expect(discord.webhook.send).not.toHaveBeenCalled();
  });

  it("saves a real webhook", async () => {
    const res = mockRes();
    const webhook = "https://discord.com/api/webhooks/42/token";
    await GroupConfig.setDiscordWebhook(
      partial<Request>({ params: { groupId }, body: { webhook } }),
      res
    );

    expect(GroupConfigService.setDiscordWebhook).toHaveBeenCalledWith(groupId, webhook);
    expect(res.json).toHaveBeenCalledWith({});
  });
});

describe("fetchConfig", () => {
  it("masks the webhook token for non-admins", async () => {
    const res = mockRes();
    await GroupConfig.fetchConfig(
      partial<Request>({ params: { groupId }, groupAccess: { member: true, admin: false } }),
      res
    );

    expect(res.json.mock.calls[0][0].DiscordWebhook).toBe(
      "https://discord.com/api/webhooks/42/****"
    );
  });
});
