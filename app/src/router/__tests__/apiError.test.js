// The one place an /api failure becomes a response.
const express = require("express");
const request = require("supertest");
const { translateErrors, apiErrorHandler } = require("../../middleware/apiError");
const { ApiError, INTERNAL_ERROR_BODY } = require("../../util/ApiError");
const { DefaultLogger } = require("../../util/Logger");

function appWith(build) {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  build(router);
  router.use(apiErrorHandler);
  app.use("/api", router);
  return app;
}

describe("apiErrorHandler", () => {
  let logged;
  beforeEach(() => {
    logged = jest.spyOn(DefaultLogger, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  // Express 5 forwards a rejected async handler; handlers rely on it instead of a wrapper.
  test("a rejected async handler answers the common 500 body and is logged with its route", async () => {
    const app = appWith(router =>
      router.get("/boom", async () => {
        throw new Error("select * from secret");
      })
    );

    const res = await request(app).get("/api/boom");

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR_BODY);
    expect(JSON.stringify(res.body)).not.toContain("secret");
    expect(logged).toHaveBeenCalledWith("[api] GET /api/boom", expect.any(Error));
  });

  test("a synchronous throw and a thrown non-Error answer the same 500", async () => {
    const app = appWith(router => {
      router.get("/sync", () => {
        throw new Error("sync");
      });
      router.get("/string", async () => {
        throw "plain string";
      });
    });

    for (const path of ["/api/sync", "/api/string"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(500);
      expect(res.body).toEqual(INTERNAL_ERROR_BODY);
    }
  });

  test("an ApiError answers its own status and body without being logged", async () => {
    const app = appWith(router =>
      router.get("/conflict", async () => {
        throw new ApiError(409, { code: "TAKEN", message: "已被買走" });
      })
    );

    const res = await request(app).get("/api/conflict");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: "TAKEN", message: "已被買走" });
    expect(logged).not.toHaveBeenCalled();
  });

  test("a path that cannot be decoded answers 400, not a logged failure", async () => {
    const app = appWith(router => router.get("/profile/:id", (req, res) => res.json({})));

    const res = await request(app).get("/api/profile/%E0%A4%A");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request", message: "請求格式不正確" });
    expect(logged).not.toHaveBeenCalled();
  });

  test("an error after the response started is left to Express", () => {
    const next = jest.fn();
    const res = { headersSent: true, status: jest.fn(), json: jest.fn() };
    const error = new Error("late");

    apiErrorHandler(error, { method: "GET", originalUrl: "/" }, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("translateErrors", () => {
  let logged;
  beforeEach(() => {
    logged = jest.spyOn(DefaultLogger, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  const domainError = code => Object.assign(new Error(code), { code });

  function domainApp(translate) {
    return appWith(router => {
      const domain = express.Router();
      domain.get("/known", async () => {
        throw domainError("NOT_OPEN");
      });
      domain.get("/unknown", async () => {
        throw domainError("SOMETHING_ELSE");
      });
      domain.use(translateErrors(translate));
      router.use("/domain", domain);
      router.get("/other", async () => {
        throw domainError("NOT_OPEN");
      });
    });
  }

  const translate = error =>
    error.code === "NOT_OPEN" ? new ApiError(409, { code: "NOT_OPEN" }) : null;

  test("a router's translation decides the response for its own domain errors", async () => {
    const res = await request(domainApp(translate)).get("/api/domain/known");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: "NOT_OPEN" });
  });

  test("an error the translation does not know stays unexpected", async () => {
    const res = await request(domainApp(translate)).get("/api/domain/unknown");

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR_BODY);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  test("a translation applies only inside the router that declares it", async () => {
    const res = await request(domainApp(translate)).get("/api/other");

    expect(res.status).toBe(500);
  });

  test("a translation that throws still ends in the common 500", async () => {
    const res = await request(
      domainApp(() => {
        throw new Error("translation bug");
      })
    ).get("/api/domain/known");

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR_BODY);
  });

  test("a translation can conceal an unexpected error from the shared log", async () => {
    const res = await request(
      domainApp((_error, req) => new ApiError(500, { ...INTERNAL_ERROR_BODY, path: req.path }))
    ).get("/api/domain/unknown");

    expect(res.status).toBe(500);
    expect(res.body.path).toBe("/unknown");
    expect(logged).not.toHaveBeenCalled();
  });
});
