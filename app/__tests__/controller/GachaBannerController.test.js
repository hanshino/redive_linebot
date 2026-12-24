// GachaBannerController.listBanners — the admin list carries each banner's characterIds.

jest.mock("../../src/model/princess/GachaBanner", () => ({
  allWithCharacterIds: jest.fn(),
}));

const GachaBanner = require("../../src/model/princess/GachaBanner");
const { throughApi } = require("../helpers/throughApi");
const { listBanners } = throughApi(require("../../src/controller/princess/GachaBannerController"));

function fakeRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

describe("GachaBannerController.listBanners", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns banners with characterIds, newest start first", async () => {
    const rows = [
      { id: 2, name: "B", characterIds: [101, 102] },
      { id: 1, name: "A", characterIds: [] },
    ];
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
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    await listBanners({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    spy.mockRestore();
  });
});
