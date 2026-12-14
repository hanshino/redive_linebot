const mysql = require("../../src/util/mysql");
const YearRecapController = require("../../src/controller/application/YearRecapController");

// mysql is mocked globally in __tests__/setup.js.
function mockRow(row) {
  const qb = {
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(row),
  };
  mysql.mockImplementation(() => qb);
  return qb;
}

const makeRes = () => {
  const res = { json: jest.fn(), status: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
};
const req = { profile: { userId: "Uself" } };

describe("YearRecapController", () => {
  test("apiGetLatest returns only the caller's newest recap, flattened with its year", async () => {
    const qb = mockRow({ year: 2026, payload: { chat: { messages: 5 } } });
    const res = makeRes();

    await YearRecapController.apiGetLatest(req, res);

    expect(qb.where).toHaveBeenCalledWith({ user_id: "Uself" });
    expect(qb.orderBy).toHaveBeenCalledWith("year", "desc");
    expect(res.json).toHaveBeenCalledWith({ year: 2026, chat: { messages: 5 } });
  });

  test("apiGetLatest answers 404 when the user has no recap", async () => {
    mockRow(undefined);
    const res = makeRes();

    await YearRecapController.apiGetLatest(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: "not_found" });
  });

  test("showEntry replies a card whose only action is the recap link", async () => {
    const context = { replyFlex: jest.fn() };

    YearRecapController.showEntry(context);

    const [alt, bubble] = context.replyFlex.mock.calls[0];
    expect(alt).toBe("年度回顧");
    expect(bubble.footer.contents[0].action.uri).toMatch(/\/recap$/);
  });
});
