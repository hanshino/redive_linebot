const request = require("supertest");
const { createApp } = require("../helpers/createApp");

const { webhook } = require("../../src/util/discord");

const VALID = "https://discord.com/api/webhooks/123/abc-DEF_9";

let app;
beforeAll(() => {
  app = createApp();
});

describe("POST /api/discord/webhook-test", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 200 when webhook test succeeds", async () => {
    webhook.test.mockResolvedValue(true);

    const res = await request(app).post("/api/discord/webhook-test").send({ webhook: VALID });

    expect(res.status).toBe(200);
    expect(webhook.test).toHaveBeenCalledWith(VALID);
  });

  it("returns 403 when webhook test fails", async () => {
    webhook.test.mockResolvedValue(false);

    const res = await request(app).post("/api/discord/webhook-test").send({ webhook: VALID });

    expect(res.status).toBe(403);
  });

  it("returns 403 when webhook test throws", async () => {
    webhook.test.mockRejectedValue(new Error("Network error"));

    const res = await request(app).post("/api/discord/webhook-test").send({ webhook: VALID });

    expect(res.status).toBe(403);
  });

  it.each([
    ["the masked value", "https://discord.com/api/webhooks/123/****"],
    ["a non-discord host", "http://169.254.169.254/latest/meta-data"],
    ["a look-alike host", "https://discord.com.evil.example/api/webhooks/1/abc"],
    ["a missing token", "https://discord.com/api/webhooks/123"],
    ["no value", undefined],
  ])("rejects %s with 400 and never calls Discord", async (_label, url) => {
    const res = await request(app).post("/api/discord/webhook-test").send({ webhook: url });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("invalid_webhook");
    expect(webhook.test).not.toHaveBeenCalled();
  });
});
