// Regression coverage for showGodStoneRank's name-batching change:
// previously it called lineClient.getUserProfile(userId) once per ranked
// row (N LINE calls per request). It must now resolve all names in a
// single UserModel.getProfiles(ids) call and preserve the JSON shape /
// order / 未知N fallback.
jest.mock("../../../model/application/Inventory", () => ({
  inventory: { getGodStoneRank: jest.fn() },
}));
jest.mock("../../../model/application/UserModel", () => ({
  getProfiles: jest.fn(),
}));

const { inventory } = require("../../../model/application/Inventory");
const UserModel = require("../../../model/application/UserModel");
const gacha = require("../gacha");

function createRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const A = "U" + "a".repeat(32);
const B = "U" + "b".repeat(32);
const C = "U" + "c".repeat(32);

describe("gacha.api.showGodStoneRank", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("resolves all displayNames via a single UserModel.getProfiles call, not per-row LINE lookups", async () => {
    inventory.getGodStoneRank.mockResolvedValue([
      { userId: A, amount: 300 },
      { userId: B, amount: 200 },
    ]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([
        [A, { displayName: "Alice", pictureUrl: null }],
        [B, { displayName: "Bob", pictureUrl: null }],
      ])
    );

    const req = {};
    const res = createRes();
    await gacha.api.showGodStoneRank(req, res);

    expect(UserModel.getProfiles).toHaveBeenCalledTimes(1);
    expect(UserModel.getProfiles).toHaveBeenCalledWith([A, B]);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([
      { amount: 300, displayName: "Alice", pictureUrl: null },
      { amount: 200, displayName: "Bob", pictureUrl: null },
    ]);
  });

  it("passes the user's pictureUrl through for the podium avatar", async () => {
    inventory.getGodStoneRank.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: "https://profile.line-scdn.net/a" }]])
    );

    const res = createRes();
    await gacha.api.showGodStoneRank({}, res);

    expect(res.body[0].pictureUrl).toBe("https://profile.line-scdn.net/a");
  });

  it("falls back to 未知N (1-indexed) when the batch lookup has no name for a row", async () => {
    inventory.getGodStoneRank.mockResolvedValue([
      { userId: A, amount: 300 },
      { userId: C, amount: 100 },
    ]);
    // A has a name, C is missing entirely from the Map (never existed in `user` table).
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: null }]])
    );

    const req = {};
    const res = createRes();
    await gacha.api.showGodStoneRank(req, res);

    expect(res.body).toEqual([
      { amount: 300, displayName: "Alice", pictureUrl: null },
      { amount: 100, displayName: "未知2", pictureUrl: null },
    ]);
  });

  it("falls back to 未知N when the resolved name is an empty string", async () => {
    inventory.getGodStoneRank.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(new Map([[A, { displayName: "", pictureUrl: null }]]));

    const res = createRes();
    await gacha.api.showGodStoneRank({}, res);

    expect(res.body).toEqual([{ amount: 300, displayName: "未知1", pictureUrl: null }]);
  });

  it("does not fail the request when a name is missing (degrades to fallback, no throw)", async () => {
    inventory.getGodStoneRank.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(new Map());

    const res = createRes();
    await expect(gacha.api.showGodStoneRank({}, res)).resolves.toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([{ amount: 300, displayName: "未知1", pictureUrl: null }]);
  });

  it("returns 400 and does not call getProfiles when the ranking query itself fails", async () => {
    inventory.getGodStoneRank.mockRejectedValue(new Error("db down"));

    const res = createRes();
    await gacha.api.showGodStoneRank({}, res);

    expect(UserModel.getProfiles).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
  });

  it("never touches the LINE client (module no longer imports getClient)", async () => {
    const bot = require("../../../lib/bot");
    inventory.getGodStoneRank.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: null }]])
    );

    await gacha.api.showGodStoneRank({}, createRes());

    // gacha.js does not require the bot getClient at module scope
    // (removed alongside the per-row profile lookup); getClient must never
    // fire as a side effect of ranking requests.
    expect(bot.getClient).not.toHaveBeenCalled();
  });
});
