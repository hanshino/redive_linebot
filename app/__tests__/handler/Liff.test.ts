import type { Request, Response } from "express";
import { showId } from "../../src/handler/Liff";

function ask(query: Record<string, unknown>): unknown {
  const json = jest.fn<undefined, [unknown]>();
  showId({ query } as unknown as Request, { json } as unknown as Response);
  return json.mock.calls[0]?.[0];
}

describe("GET /api/liff-ids", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env["LINE_LIFF_ID"] = "default-id";
    process.env["LINE_LIFF_FULL_ID"] = "full-id";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("answers the app of the size asked for", () => {
    expect(ask({ size: "Full" })).toEqual({ id: "full-id" });
  });

  it("answers the default app without a size, or with one it does not know", () => {
    expect(ask({})).toEqual({ id: "default-id" });
    expect(ask({ size: "huge" })).toEqual({ id: "default-id" });
    expect(ask({ size: ["full", "tall"] })).toEqual({ id: "default-id" });
  });
});
