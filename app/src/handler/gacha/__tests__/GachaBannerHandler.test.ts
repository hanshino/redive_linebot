// GachaBannerController.listBanners — the admin list carries each banner's characterIds.

import type { Response } from "express";
import * as GachaBannerModule from "../../../model/gacha/GachaBanner";
import type { GachaBannerWithCharacters } from "../../../model/gacha/GachaBanner";
import { throughApi } from "../../../../__tests__/helpers/throughApi";
import * as GachaBannerHandler from "../GachaBannerHandler";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../model/gacha/GachaBanner", () => ({
  allWithCharacterIds: jest.fn(),
}));

const GachaBanner = jest.mocked(GachaBannerModule);

const { listBanners } = throughApi(GachaBannerHandler);

function fakeRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

describe("GachaBannerController.listBanners", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns banners with characterIds, newest start first", async () => {
    const rows = partial<GachaBannerWithCharacters[]>([
      { id: 2, name: "B", characterIds: [101, 102] },
      { id: 1, name: "A", characterIds: [] },
    ]);
    GachaBanner.allWithCharacterIds.mockResolvedValue(rows);
    const res = fakeRes();

    await listBanners({}, res);

    expect(GachaBanner.allWithCharacterIds).toHaveBeenCalledWith({
      order: [{ column: "start_at", direction: "desc" }],
    });
    expect(res.json).toHaveBeenCalledWith(rows);
  });

  it("answers 500 when the query fails", async () => {
    GachaBanner.allWithCharacterIds.mockRejectedValue(new Error("db down"));
    const res = fakeRes();
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await listBanners({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    spy.mockRestore();
  });
});
