import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import * as GroupRecordHandlerModule from "../../src/handler/group/GroupRecordHandler";
import * as GroupConfigHandlerModule from "../../src/handler/group/GroupConfigHandler";

// Authorization is covered in src/middleware/__tests__/groupAccess.test.ts; these
// tests only check routing, so the caller is a group admin.
jest.mock("../../src/service/group/GroupAccessService", () => ({
  resolve: jest.fn().mockResolvedValue({ member: true, admin: true }),
}));

jest.mock("../../src/handler/group/GroupRecordHandler", () => ({
  getRankDatas: jest.fn((req: Request, res: Response) =>
    res.json({ groupId: req.params["groupId"], ranks: [] })
  ),
}));

jest.mock("../../src/handler/group/GroupConfigHandler", () => ({
  setSender: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  switchConfig: jest.fn((req: Request, res: Response) =>
    res.json({ name: req.params["name"], status: req.params["status"] })
  ),
  setDiscordWebhook: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  setWelcomeMessage: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  removeDiscordWebhook: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
  listConfigs: jest.fn((_req: Request, res: Response) => res.json([])),
  fetchConfig: jest.fn((_req: Request, res: Response) => res.json({ config: {} })),
  testDiscordWebhook: jest.fn((_req: Request, res: Response) => res.json({ success: true })),
}));

const GroupRecordHandler = jest.mocked(GroupRecordHandlerModule);
const GroupConfigHandler = jest.mocked(GroupConfigHandlerModule);

const groupId = "C" + "a".repeat(32);

let app: Express;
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
