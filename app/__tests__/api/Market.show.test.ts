import type { Request, Response } from "express";
import * as MarketController from "../../src/handler/Market";
import * as MarketDetailModelModule from "../../src/model/application/MarketDetail";
import type { MarketListing } from "../../src/model/application/MarketDetail";
import * as UserModelModule from "../../src/model/application/UserModel";
import { partial, stub } from "../helpers/partial";

jest.mock("../../src/model/application/MarketDetail");
jest.mock("../../src/model/application/UserModel", () => ({
  getProfile: jest.fn(),
}));

const MarketDetailModel = jest.mocked(MarketDetailModelModule);
const UserModel = jest.mocked(UserModelModule);

function makeRes() {
  return {
    json: jest.fn().mockReturnThis(),
    status: jest.fn().mockReturnThis(),
  };
}

describe("MarketController.show enrichment", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("attaches seller_display_name / buyer_display_name / star", async () => {
    MarketDetailModel.getById.mockResolvedValue(
      partial<MarketListing>({
        id: 1,
        seller_id: "Useller",
        sell_target_list: ["Ubuyer"],
        price: 1000,
        item_id: 999,
        status: 0,
        name: "Pecorine",
        image: "img.png",
        star: stub(3),
      })
    );
    UserModel.getProfile.mockImplementation(userId => {
      if (userId === "Useller") return Promise.resolve({ displayName: "Alice", pictureUrl: null });
      if (userId === "Ubuyer") return Promise.resolve({ displayName: "Bob", pictureUrl: null });
      return Promise.resolve(null);
    });

    const req = partial<Request>({ params: { id: "1" }, profile: { userId: "Ubuyer" } });
    const res = makeRes();

    await MarketController.show(req, partial<Response>(res));

    const payload = res.json.mock.calls[0]?.[0];
    expect(payload.seller_display_name).toBe("Alice");
    expect(payload.buyer_display_name).toBe("Bob");
    expect(payload.star).toBe(3);
  });

  it("falls back to User-XXXX when profile lookup returns null", async () => {
    MarketDetailModel.getById.mockResolvedValue(
      partial<MarketListing>({
        id: 2,
        seller_id: "Ulongseller12345",
        sell_target_list: ["Ulongbuyer67890"],
        price: 100,
        item_id: 999,
        status: 0,
        name: "x",
        image: "x",
        star: stub(1),
      })
    );
    UserModel.getProfile.mockResolvedValue(null);

    const req = partial<Request>({ params: { id: "2" }, profile: { userId: "Ulongbuyer67890" } });
    const res = makeRes();

    await MarketController.show(req, partial<Response>(res));

    const payload = res.json.mock.calls[0]?.[0];
    expect(payload.seller_display_name).toBe("User-2345");
    expect(payload.buyer_display_name).toBe("User-7890");
  });
});
