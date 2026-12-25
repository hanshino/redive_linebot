import type { RequestHandler } from "express";
import { ApiError, type ApiErrorBody } from "../util/ApiError";

/** Up to 15 digits, so that `Number` holds every id exactly. */
const POSITIVE_ID = /^[1-9]\d{0,14}$/;

/**
 * A guard for a numeric route parameter: refuses the request with `status` and `body` unless
 * `req.params[name]` is a positive integer. The handler after it can use `Number(req.params[name])`.
 */
export function positiveIdParam(name: string, status: number, body: ApiErrorBody): RequestHandler {
  return (req, _res, next) => {
    const value = req.params[name];
    if (typeof value === "string" && POSITIVE_ID.test(value)) next();
    else next(new ApiError(status, body));
  };
}
