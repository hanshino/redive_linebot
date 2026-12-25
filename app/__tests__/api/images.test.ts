import type { Express } from "express";
import request from "supertest";
import type * as Validation from "../../src/middleware/validation";
import { createApp } from "../helpers/createApp";
import type * as CreateApp from "../helpers/createApp";
import * as pictshareModule from "../../src/util/pictshare";

jest.mock("../../src/util/pictshare", () => ({
  uploadBase64: jest.fn().mockResolvedValue({ url: "https://img.hanshino.dev/test.png" }),
}));

const pictshare = jest.mocked(pictshareModule);

interface AuthedRequest {
  profile?: { userId?: string; privilege?: number };
}
type Next = () => void;

let app: Express;
beforeAll(() => {
  app = createApp();
});

describe("POST /api/images", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 200 and uploads when caller has privilege >= 5 (default test mock)", async () => {
    const res = await request(app)
      .post("/api/images")
      .set("Authorization", "Bearer test-token")
      .send({ image: "aGVsbG8=" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, link: "https://img.hanshino.dev/test.png" });
    expect(pictshare.uploadBase64).toHaveBeenCalledWith("aGVsbG8=");
  });

  it("rejects when privilege is below the required level (5)", async () => {
    // Re-mock validation for this test only: simulate an authenticated but
    // under-privileged admin to prove the gate actually checks privilege,
    // not just presence of the middleware chain.
    jest.resetModules();
    jest.doMock("../../src/middleware/validation", () => {
      const actual = jest.requireActual<typeof Validation>("../../src/middleware/validation");
      return {
        ...actual,
        verifyToken: (req: AuthedRequest, _res: unknown, next: Next) => {
          req.profile = { userId: "U" + "a".repeat(32) };
          next();
        },
        verifyAdmin: (req: AuthedRequest, _res: unknown, next: Next) => {
          req.profile = { ...req.profile, privilege: 1 };
          next();
        },
        // Same order as the real guard, with the real privilege check.
        requireAdmin: (level?: number) => [
          (req: AuthedRequest, _res: unknown, next: Next) => {
            req.profile = { userId: "U" + "a".repeat(32), privilege: 1 };
            next();
          },
          actual.verifyPrivilege(level),
        ],
      };
    });
    jest.doMock("../../src/util/pictshare", () => ({
      uploadBase64: jest.fn().mockResolvedValue({ url: "https://img.hanshino.dev/test.png" }),
    }));

    const { createApp: isolatedCreateApp } =
      jest.requireActual<typeof CreateApp>("../helpers/createApp");
    const isolatedApp = isolatedCreateApp();

    const res = await request(isolatedApp)
      .post("/api/images")
      .set("Authorization", "Bearer test-token")
      .send({ image: "aGVsbG8=" });

    expect(res.status).toBe(403);

    jest.dontMock("../../src/middleware/validation");
    jest.dontMock("../../src/util/pictshare");
    jest.resetModules();
  });
});
