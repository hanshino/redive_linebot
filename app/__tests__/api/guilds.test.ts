import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import * as GuildHandlerModule from "../../src/handler/group/GuildHandler";
import * as GuildBattleHandlerModule from "../../src/handler/guildbattle/GuildBattleHandler";

// Authorization is covered in src/middleware/__tests__/groupAccess.test.ts; these
// tests only check routing, so the caller is a group admin.
jest.mock("../../src/service/group/GroupAccessService", () => ({
  resolve: jest.fn().mockResolvedValue({ member: true, admin: true }),
}));

jest.mock("../../src/handler/group/GuildHandler", () => ({
  getGuildSummarys: jest.fn((_req: Request, res: Response) => res.json({ guilds: [] })),
  getGuildSummary: jest.fn((req: Request, res: Response) =>
    res.json({ guildId: req.params["guildId"] })
  ),
}));

jest.mock("../../src/handler/guildbattle/GuildBattleHandler", () => ({
  showSigninList: jest.fn((req: Request, res: Response) =>
    res.json({ month: req.params["month"], list: [] })
  ),
  getGuildBattleConfig: jest.fn((_req: Request, res: Response) => res.json({ config: {} })),
  updateGuildBattleConfig: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

const GuildHandler = jest.mocked(GuildHandlerModule);
const GuildBattleHandler = jest.mocked(GuildBattleHandlerModule);

const guildId = "C" + "a".repeat(32);

let app: Express;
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
