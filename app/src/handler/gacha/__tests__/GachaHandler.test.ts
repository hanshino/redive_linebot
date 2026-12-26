// GachaHandler insertCharacter / updateCharacter — only a star of 1, 2 or 3 reaches gacha_pool.

import type { Response } from "express";
import * as GachaPoolModule from "../../../model/gacha/GachaPool";
import { throughApi } from "../../../../__tests__/helpers/throughApi";
import * as GachaHandler from "../GachaHandler";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../model/gacha/GachaPool", () => ({
  insertNewData: jest.fn(),
  updateData: jest.fn(),
}));

const GachaPool = jest.mocked(GachaPoolModule);

const { insertCharacter, updateCharacter } = throughApi(GachaHandler);

function fakeRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

// What the admin page sends, without the star.
const CHARACTER = {
  name: "佩可",
  headImage_url: "https://example.com/peco.png",
  rate: "0.5",
  is_princess: 1,
  tag: "",
};

const GOOD_STARS = [1, 2, 3, "1", "2", "3"];
const BAD_STARS = [null, "", " ", "abc", " 3", "3.0", 0, 4, -1, 1.5, true, false, [3], {}];

const REFUSAL = { message: "star must be 1, 2 or 3" };

beforeEach(() => jest.clearAllMocks());

describe("GachaHandler.insertCharacter star", () => {
  it.each(GOOD_STARS)("stores a character with star %j", async star => {
    const res = fakeRes();

    await insertCharacter({ body: { ...CHARACTER, star } }, res);

    expect(GachaPool.insertNewData).toHaveBeenCalledWith({ ...CHARACTER, star });
    expect(res.json).toHaveBeenCalledWith({});
  });

  it.each(BAD_STARS)("refuses star %j", async star => {
    const res = fakeRes();

    await insertCharacter({ body: { ...CHARACTER, star } }, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(REFUSAL);
    expect(GachaPool.insertNewData).not.toHaveBeenCalled();
  });

  it("refuses a character without a star", async () => {
    const res = fakeRes();

    await insertCharacter({ body: CHARACTER }, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(REFUSAL);
    expect(GachaPool.insertNewData).not.toHaveBeenCalled();
  });

  // The model takes field names in any letter case.
  it.each([{ Star: "abc" }, { star: 3, STAR: "abc" }])("refuses %j", async stars => {
    const res = fakeRes();

    await insertCharacter({ body: { ...CHARACTER, ...stars } }, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(GachaPool.insertNewData).not.toHaveBeenCalled();
  });
});

describe("GachaHandler.updateCharacter star", () => {
  it.each(GOOD_STARS)("stores star %j", async star => {
    const res = fakeRes();

    await updateCharacter({ body: { id: 7, data: { star } } }, res);

    expect(GachaPool.updateData).toHaveBeenCalledWith(7, { star });
    expect(res.json).toHaveBeenCalledWith({});
  });

  it("leaves the star alone when none is sent", async () => {
    const res = fakeRes();

    await updateCharacter({ body: { id: 7, data: { name: "凱留" } } }, res);

    expect(GachaPool.updateData).toHaveBeenCalledWith(7, { name: "凱留" });
    expect(res.json).toHaveBeenCalledWith({});
  });

  it.each([...BAD_STARS.map(star => ({ star })), { Star: "abc" }])("refuses %j", async data => {
    const res = fakeRes();

    await updateCharacter({ body: { id: 7, data } }, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(REFUSAL);
    expect(GachaPool.updateData).not.toHaveBeenCalled();
  });
});
