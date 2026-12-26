// Regression coverage for showGodStoneRank's name-batching change:
// previously it called lineClient.getUserProfile(userId) once per ranked
// row (N LINE calls per request). It must now resolve all names in a
// single UserModel.getProfiles(ids) call and preserve the JSON shape /
// order / 未知N fallback.
import type { Request } from "express";
import * as gacha from "../../../handler/gacha/GachaHandler";
import * as bot from "../../../lib/bot";
import * as UserModelModule from "../../../model/user/User";
import * as StoneLedgerServiceModule from "../../../service/stone/StoneLedgerService";
import { partial, stub } from "../../../../__tests__/helpers/partial";

jest.mock("../../../service/stone/StoneLedgerService", () => ({
  topBalances: jest.fn(),
}));
jest.mock("../../../model/user/User", () => ({
  getProfiles: jest.fn(),
}));

const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);
const UserModel = jest.mocked(UserModelModule);

interface RankRow {
  amount: number;
  displayName: string;
  pictureUrl: string | null;
}

interface FakeResponse {
  statusCode: number;
  body: RankRow[] | undefined;
  status: (code: number) => FakeResponse;
  json: (payload: RankRow[]) => FakeResponse;
}

const showGodStoneRank = (res: FakeResponse) =>
  gacha.showGodStoneRank(partial<Request>({}), stub(res));

function createRes(): FakeResponse {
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

describe("gacha.showGodStoneRank", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("resolves all displayNames via a single UserModel.getProfiles call, not per-row LINE lookups", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([
      { userId: A, amount: 300 },
      { userId: B, amount: 200 },
    ]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([
        [A, { displayName: "Alice", pictureUrl: null }],
        [B, { displayName: "Bob", pictureUrl: null }],
      ])
    );

    const res = createRes();
    await showGodStoneRank(res);

    expect(UserModel.getProfiles).toHaveBeenCalledTimes(1);
    expect(UserModel.getProfiles).toHaveBeenCalledWith([A, B]);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([
      { amount: 300, displayName: "Alice", pictureUrl: null },
      { amount: 200, displayName: "Bob", pictureUrl: null },
    ]);
  });

  it("passes the user's pictureUrl through for the podium avatar", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: "https://profile.line-scdn.net/a" }]])
    );

    const res = createRes();
    await showGodStoneRank(res);

    expect(res.body?.[0]?.pictureUrl).toBe("https://profile.line-scdn.net/a");
  });

  it("falls back to 未知N (1-indexed) when the batch lookup has no name for a row", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([
      { userId: A, amount: 300 },
      { userId: C, amount: 100 },
    ]);
    // A has a name, C is missing entirely from the Map (never existed in `user` table).
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: null }]])
    );

    const res = createRes();
    await showGodStoneRank(res);

    expect(res.body).toEqual([
      { amount: 300, displayName: "Alice", pictureUrl: null },
      { amount: 100, displayName: "未知2", pictureUrl: null },
    ]);
  });

  it("falls back to 未知N when the resolved name is an empty string", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(new Map([[A, { displayName: "", pictureUrl: null }]]));

    const res = createRes();
    await showGodStoneRank(res);

    expect(res.body).toEqual([{ amount: 300, displayName: "未知1", pictureUrl: null }]);
  });

  it("does not fail the request when a name is missing (degrades to fallback, no throw)", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(new Map());

    const res = createRes();
    await expect(showGodStoneRank(res)).resolves.toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([{ amount: 300, displayName: "未知1", pictureUrl: null }]);
  });

  it("returns 400 and does not call getProfiles when the ranking query itself fails", async () => {
    StoneLedgerService.topBalances.mockRejectedValue(new Error("db down"));

    const res = createRes();
    await showGodStoneRank(res);

    expect(UserModel.getProfiles).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
  });

  it("never touches the LINE client (module no longer imports getClient)", async () => {
    StoneLedgerService.topBalances.mockResolvedValue([{ userId: A, amount: 300 }]);
    UserModel.getProfiles.mockResolvedValue(
      new Map([[A, { displayName: "Alice", pictureUrl: null }]])
    );

    await showGodStoneRank(createRes());

    // The handler does not require the bot getClient at module scope
    // (removed alongside the per-row profile lookup); getClient must never
    // fire as a side effect of ranking requests.
    expect(bot.getClient).not.toHaveBeenCalled();
  });
});
