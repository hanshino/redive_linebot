const request = require("supertest");
const { createApp } = require("../helpers/createApp");

// Authorization is covered in src/router/__tests__/groupAccess.test.js; these
// tests only check routing, so the caller is a group admin.
jest.mock("../../src/service/GroupAccessService", () => ({
  resolve: jest.fn().mockResolvedValue({ member: true, admin: true }),
}));

jest.mock("../../src/handler/Guild", () => ({
  getGuildSummarys: jest.fn((req, res) => res.json({ guilds: [] })),
  getGuildSummary: jest.fn((req, res) => res.json({ guildId: req.params.guildId })),
}));

jest.mock("../../src/handler/GuildBattle", () => ({
  showSigninList: jest.fn((req, res) => res.json({ month: req.params.month, list: [] })),
  getGuildBattleConfig: jest.fn((req, res) => res.json({ config: {} })),
  updateGuildBattleConfig: jest.fn((req, res) => res.json({ success: true })),
}));

const GuildHandler = require("../../src/handler/Guild");
const GuildBattleHandler = require("../../src/handler/GuildBattle");

const guildId = "C" + "a".repeat(32);

let app;
beforeAll(() => {
  app = createApp();
});

describe("Guild API endpoints", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/guilds", () => {
    it("returns 200 with guild list", async () => {
      const res = await request(app).get("/api/guilds");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ guilds: [] });
      expect(GuildHandler.getGuildSummarys).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/guilds/:guildId", () => {
    it("returns 200 with guild summary", async () => {
      const res = await request(app).get(`/api/guilds/${guildId}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ guildId });
      expect(GuildHandler.getGuildSummary).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/guilds/:guildId/battle-signs/months/:month", () => {
    it("returns 200 with signin list", async () => {
      const res = await request(app).get(`/api/guilds/${guildId}/battle-signs/months/202601`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ month: "202601", list: [] });
      expect(GuildBattleHandler.showSigninList).toHaveBeenCalledTimes(1);
    });
  });

  describe("GET /api/guilds/:guildId/battle-config", () => {
    it("returns 200 with battle config", async () => {
      const res = await request(app).get(`/api/guilds/${guildId}/battle-config`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ config: {} });
      expect(GuildBattleHandler.getGuildBattleConfig).toHaveBeenCalledTimes(1);
    });
  });

  describe("PUT /api/guilds/:guildId/battle-config", () => {
    it("returns 200 on success", async () => {
      const res = await request(app)
        .put(`/api/guilds/${guildId}/battle-config`)
        .send({ signMessage: "Updated" });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(GuildBattleHandler.updateGuildBattleConfig).toHaveBeenCalledTimes(1);
    });
  });
});
