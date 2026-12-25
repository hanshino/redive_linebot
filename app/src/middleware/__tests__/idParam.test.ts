import express from "express";
import request from "supertest";
import { apiErrorHandler } from "../apiError";
import { positiveIdParam } from "../idParam";

const app = express();
app.get("/items/:id", positiveIdParam("id", 404, { message: "no such item" }), (req, res) => {
  res.json({ id: Number(req.params["id"]) });
});
app.use(apiErrorHandler);

test.each(["1", "42", "999999999999999"])("lets %s through", async id => {
  const res = await request(app).get(`/items/${id}`);

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ id: Number(id) });
});

test.each(["0", "-1", "1.5", "1abc", "abc", "1e3", "0x10", "%201", "9999999999999999"])(
  "refuses %s with the given answer",
  async id => {
    const res = await request(app).get(`/items/${id}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "no such item" });
  }
);
