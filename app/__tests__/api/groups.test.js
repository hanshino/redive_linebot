const request = require("supertest");
const { createApp } = require("../helpers/createApp");

// Authorization is covered in src/router/__tests__/groupAccess.test.js; these
// tests only check routing, so the caller is a group admin.
jest.mock("../../src/service/GroupAccessService", () => ({
  resolve: jest.fn().mockResolvedValue({ member: true, admin: true }),
}));

jest.mock("../../src/handler/GroupRecord", () => ({
  getRankDatas: jest.fn((req, res) => res.json({ groupId: req.params.groupId, ranks: [] })),
}));

jest.mock("../../src/handler/GroupConfig", () => ({
  setSender: jest.fn((req, res) => res.json({ success: true })),
  switchConfig: jest.fn((req, res) =>
    res.json({ name: req.params.name, status: req.params.status })
  ),
  setDiscordWebhook: jest.fn((req, res) => res.json({ success: true })),
  setWelcomeMessage: jest.fn((req, res) => res.json({ success: true })),
  removeDiscordWebhook: jest.fn((req, res) => res.json({ success: true })),
  listConfigs: jest.fn((req, res) => res.json([])),
  fetchConfig: jest.fn((req, res) => res.json({ config: {} })),
  testDiscordWebhook: jest.fn((req, res) => res.json({ success: true })),
}));

const GroupRecordHandler = require("../../src/handler/GroupRecord");
const GroupConfigHandler = require("../../src/handler/GroupConfig");

const groupId = "C" + "a".repeat(32);

let app;
beforeAll(() => {
  app = createApp();
});

describe("Group API endpoints", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/groups/:groupId/speak-rank", () => {
    it("returns 200 with rank data", async () => {
      const res = await request(app).get(`/api/groups/${groupId}/speak-rank`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ groupId, ranks: [] });
      expect(GroupRecordHandler.getRankDatas).toHaveBeenCalledTimes(1);
    });
  });

  describe("PUT /api/groups/:groupId/sender", () => {
    it("returns 200 on success", async () => {
      const res = await request(app).put(`/api/groups/${groupId}/sender`).send({ sender: "test" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(GroupConfigHandler.setSender).toHaveBeenCalledTimes(1);
    });
  });

  describe("PUT /api/groups/:groupId/features/:name/:status", () => {
    it("returns 200 with feature name and status", async () => {
      const res = await request(app).put(`/api/groups/${groupId}/features/Gacha/1`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ name: "Gacha", status: "1" });
      expect(GroupConfigHandler.switchConfig).toHaveBeenCalledTimes(1);
    });
  });

  describe("POST /api/groups/:groupId/discord-webhook", () => {
    it("returns 200 on success", async () => {
      const res = await request(app)
        .post(`/api/groups/${groupId}/discord-webhook`)
        .send({ webhook: "https://discord.com/api/webhooks/test" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(GroupConfigHandler.setDiscordWebhook).toHaveBeenCalledTimes(1);
    });
  });

  describe("POST /api/groups/:groupId/welcome-message", () => {
    it("returns 200 on success", async () => {
      const res = await request(app)
        .post(`/api/groups/${groupId}/welcome-message`)
        .send({ message: "Welcome!" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(GroupConfigHandler.setWelcomeMessage).toHaveBeenCalledTimes(1);
    });
  });

  describe("DELETE /api/groups/:groupId/discord-webhook", () => {
    it("returns 200 on success", async () => {
      const res = await request(app).delete(`/api/groups/${groupId}/discord-webhook`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(GroupConfigHandler.removeDiscordWebhook).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/groups/:groupId/config", () => {
    it("returns 200 with config", async () => {
      const res = await request(app).get(`/api/groups/${groupId}/config`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ config: {} });
      expect(GroupConfigHandler.fetchConfig).toHaveBeenCalledTimes(1);
    });
  });
});
