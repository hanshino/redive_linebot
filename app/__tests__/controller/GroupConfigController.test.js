jest.mock("../../src/model/application/GuildConfig", () => ({
  setDiscordWebhook: jest.fn().mockResolvedValue(1),
  fetchConfig: jest.fn().mockResolvedValue({ Gacha: "Y" }),
  getDiscordWebhook: jest.fn().mockResolvedValue("https://discord.com/api/webhooks/42/secret"),
  getWelcomeMessage: jest.fn().mockResolvedValue(""),
  getSender: jest.fn().mockResolvedValue({}),
}));

const GuildConfigModel = require("../../src/model/application/GuildConfig");
const discord = require("../../src/util/discord");
const GroupConfig = require("../../src/controller/application/GroupConfig");

const groupId = "C" + "a".repeat(32);

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

beforeEach(() => jest.clearAllMocks());

describe("isDiscordWebhook", () => {
  it.each([
    "https://discord.com/api/webhooks/123/abc-DEF_9",
    "https://discordapp.com/api/webhooks/123/abc",
    "https://ptb.discord.com/api/webhooks/123/abc",
  ])("accepts %s", url => {
    expect(GroupConfig.isDiscordWebhook(url)).toBe(true);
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
    expect(GroupConfig.isDiscordWebhook(url)).toBe(false);
  });
});

describe("api.setDiscordWebhook", () => {
  it("refuses the masked value instead of saving it", async () => {
    const res = mockRes();
    await GroupConfig.api.setDiscordWebhook(
      { params: { groupId }, body: { webhook: "https://discord.com/api/webhooks/42/****" } },
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(GuildConfigModel.setDiscordWebhook).not.toHaveBeenCalled();
    expect(discord.webhook.send).not.toHaveBeenCalled();
  });

  it("saves a real webhook", async () => {
    const res = mockRes();
    const webhook = "https://discord.com/api/webhooks/42/token";
    await GroupConfig.api.setDiscordWebhook({ params: { groupId }, body: { webhook } }, res);

    expect(GuildConfigModel.setDiscordWebhook).toHaveBeenCalledWith(groupId, webhook);
    expect(res.json).toHaveBeenCalledWith({});
  });
});

describe("api.fetchConfig", () => {
  it("masks the webhook token for non-admins", async () => {
    const res = mockRes();
    await GroupConfig.api.fetchConfig(
      { params: { groupId }, groupAccess: { member: true, admin: false } },
      res
    );

    expect(res.json.mock.calls[0][0].DiscordWebhook).toBe(
      "https://discord.com/api/webhooks/42/****"
    );
  });
});
