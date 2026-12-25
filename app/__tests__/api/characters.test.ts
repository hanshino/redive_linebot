import type { Express, Request, Response } from "express";
import request from "supertest";
import { createApp } from "../helpers/createApp";
import * as CharacterHandlerModule from "../../src/handler/character/CharacterHandler";

jest.mock("../../src/handler/character/CharacterHandler", () => ({
  getCharacterImages: jest.fn((_req: Request, res: Response) => {
    res.json([
      { unitId: 100101, unitName: "Pecorine", fullImage: "full.png", headImage: "head.png" },
      { unitId: 100201, unitName: "Kokkoro", fullImage: "full.png", headImage: "head.png" },
    ]);
  }),
}));

const CharacterHandler = jest.mocked(CharacterHandlerModule);

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("GET /api/characters/images", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 200 with an array of character images", async () => {
    const res = await request(app).get("/api/characters/images");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
  });

  it("returns character objects with expected fields", async () => {
    const res = await request(app).get("/api/characters/images");

    res.body.forEach((character: unknown) => {
      expect(character).toHaveProperty("unitId");
      expect(character).toHaveProperty("unitName");
      expect(character).toHaveProperty("fullImage");
      expect(character).toHaveProperty("headImage");
    });
  });

  it("calls getCharacterImages handler", async () => {
    await request(app).get("/api/characters/images");

    expect(CharacterHandler.getCharacterImages).toHaveBeenCalledTimes(1);
  });
});
