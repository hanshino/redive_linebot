import { stub } from "../../../__tests__/helpers/partial";
import * as AdminModel from "../../model/application/Admin";
import * as validation from "../validation";

jest.unmock("../validation");

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
}

function response(): FakeResponse {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

// The real guards, on the few fields they use of an Express request and response.
async function verifyAdmin(req: object, res: FakeResponse, next: jest.Mock): Promise<void> {
  await validation.verifyAdmin(stub(req), stub(res), next);
}

function verifyPrivilege(allow: number) {
  return (req: object, res: FakeResponse, next: jest.Mock): void => {
    validation.verifyPrivilege(allow)(stub(req), stub(res), next);
  };
}

describe("verifyAdmin", () => {
  test("passes admin lookup failures to Express error handling", async () => {
    const error = new Error("admin lookup failed");
    const lookup = jest.spyOn(AdminModel, "getList").mockRejectedValue(error);
    const req = { profile: { userId: "U" + "a".repeat(32) } };
    const res = response();
    const next = jest.fn();

    try {
      await verifyAdmin(req, res, next);
    } finally {
      lookup.mockRestore();
    }

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("verifyPrivilege", () => {
  test.each(["x", "", "5x", "4", 5.5, null, undefined, -1, Infinity])(
    "rejects invalid or insufficient privilege %p",
    privilege => {
      const req = { profile: { privilege } };
      const res = response();
      const next = jest.fn();

      verifyPrivilege(5)(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({ message: "forbidden" });
      expect(next).not.toHaveBeenCalled();
    }
  );

  test.each(["5", 5, 6])("allows valid privilege %p at the required level", privilege => {
    const req = { profile: { privilege } };
    const res = response();
    const next = jest.fn();

    verifyPrivilege(5)(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("rejects a missing admin profile", () => {
    const res = response();
    const next = jest.fn();

    verifyPrivilege(5)({}, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});
