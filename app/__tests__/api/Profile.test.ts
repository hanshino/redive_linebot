import type { Request, Response } from "express";
import { getProfile } from "../../src/handler/Profile";
import { redis } from "../../src/util/redis";
import * as UserModelModule from "../../src/model/application/UserModel";
import { getClient } from "../../src/lib/bot";
import { partial } from "../helpers/partial";

jest.mock("../../src/model/application/UserModel", () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
}));
jest.mock("../../src/lib/bot", () => ({ getClient: jest.fn() }));

const UserModel = jest.mocked(UserModelModule);

function makeRes() {
  return {
    json: jest.fn().mockReturnThis(),
    status: jest.fn().mockReturnThis(),
  };
}

describe("Profile handler GET /:userId", () => {
  let lineClient: { getUserProfile: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();
    lineClient = { getUserProfile: jest.fn() };
    jest.mocked(getClient).mockReturnValue(partial<ReturnType<typeof getClient>>(lineClient));
  });

  it("serves from redis cache when available", async () => {
    jest
      .mocked(redis.get)
      .mockResolvedValue(JSON.stringify({ displayName: "Alice", pictureUrl: "x" }));
    const req = partial<Request>({ params: { userId: "Ualice" } });
    const res = makeRes();

    await getProfile(req, partial<Response>(res));

    expect(redis.get).toHaveBeenCalledWith("profile:Ualice");
    expect(res.json).toHaveBeenCalledWith({
      userId: "Ualice",
      displayName: "Alice",
      pictureUrl: "x",
    });
    expect(UserModel.getProfile).not.toHaveBeenCalled();
    expect(lineClient.getUserProfile).not.toHaveBeenCalled();
  });

  it("falls through to UserModel when redis misses", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);
    UserModel.getProfile.mockResolvedValue({ displayName: "Bob", pictureUrl: "y" });
    const req = partial<Request>({ params: { userId: "Ubob" } });
    const res = makeRes();

    await getProfile(req, partial<Response>(res));

    expect(UserModel.getProfile).toHaveBeenCalledWith("Ubob");
    expect(redis.set).toHaveBeenCalledWith(
      "profile:Ubob",
      JSON.stringify({ displayName: "Bob", pictureUrl: "y" }),
      { expiration: { type: "EX", value: 1800 } }
    );
    expect(res.json).toHaveBeenCalledWith({
      userId: "Ubob",
      displayName: "Bob",
      pictureUrl: "y",
    });
  });

  it("falls through to LINE API when both caches miss", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);
    UserModel.getProfile.mockResolvedValue(null);
    lineClient.getUserProfile.mockResolvedValue({
      displayName: "Carol",
      pictureUrl: "z",
    });
    const req = partial<Request>({ params: { userId: "Ucarol" } });
    const res = makeRes();

    await getProfile(req, partial<Response>(res));

    expect(lineClient.getUserProfile).toHaveBeenCalledWith("Ucarol");
    expect(redis.set).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      userId: "Ucarol",
      displayName: "Carol",
      pictureUrl: "z",
    });
  });

  it("returns fallback when LINE API also fails", async () => {
    jest.mocked(redis.get).mockResolvedValue(null);
    UserModel.getProfile.mockResolvedValue(null);
    lineClient.getUserProfile.mockRejectedValue(new Error("LINE 404"));
    const req = partial<Request>({ params: { userId: "Uxxxxabcd" } });
    const res = makeRes();

    await getProfile(req, partial<Response>(res));

    expect(res.json).toHaveBeenCalledWith({
      userId: "Uxxxxabcd",
      displayName: "User-abcd",
      pictureUrl: null,
    });
    expect(res.status).not.toHaveBeenCalledWith(500);
  });
});
