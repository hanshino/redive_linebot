import type { Request, Response } from "express";
import * as YearRecapController from "../YearRecapController";
import * as YearRecapHandler from "../../../handler/yearrecap/YearRecapHandler";
import { mysql } from "../../../util/mysql";
import { partial } from "../../../../__tests__/helpers/partial";

// mysql is mocked globally in __tests__/setup.ts; a query reaches it as mysql.raw(sql, params).
const raw = jest.mocked(mysql.raw);

function mockRow(row: unknown) {
  raw.mockResolvedValueOnce([row === undefined ? [] : [row]]);
}

function makeRes() {
  return Object.assign(partial<Response>({}), {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  });
}

const req = partial<Request>({ profile: { userId: "Uself" } });

describe("YearRecapController", () => {
  test("apiGetLatest returns only the caller's newest recap, flattened with its year", async () => {
    mockRow({ year: 2026, payload: { chat: { messages: 5 } } });
    const res = makeRes();

    await YearRecapHandler.apiGetLatest(req, res);

    const [sql, params] = raw.mock.calls.at(-1) ?? [];
    expect(sql).toContain("where `user_id` = ? order by `year` desc limit ?");
    expect(params).toEqual(["Uself", 1]);
    expect(res.json).toHaveBeenCalledWith({ year: 2026, chat: { messages: 5 } });
  });

  test("apiGetLatest answers 404 when the user has no recap", async () => {
    mockRow(undefined);
    const res = makeRes();

    await YearRecapHandler.apiGetLatest(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "not_found" });
  });

  test("showEntry replies a card whose only action is the recap link", async () => {
    const context = { replyFlex: jest.fn() };

    await YearRecapController.showEntry(context);

    const [alt, bubble] = context.replyFlex.mock.calls[0];
    expect(alt).toBe("年度回顧");
    expect(bubble.footer.contents[0].action.uri).toMatch(/\/recap$/);
  });
});
