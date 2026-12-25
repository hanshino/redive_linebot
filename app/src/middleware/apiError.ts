import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";
import { ApiError, INTERNAL_ERROR_BODY } from "../util/ApiError";
import { DefaultLogger } from "../util/Logger";

/**
 * The one place an /api failure becomes an HTTP response.
 *
 * Handlers return data or throw. A domain that answers its own errors with a specific status
 * and body declares that as a translation (`translateErrors`) on its router; everything else
 * is an unexpected failure and gets the same 500 body. Express 5 forwards a rejected async
 * handler here, so handlers need no wrapper and no try/catch of their own.
 */

/** The ApiError a domain error stands for, or nothing to leave the error as it is. */
export type ErrorTranslation = (error: unknown, req: Request) => ApiError | null | undefined;

/**
 * Error middleware for one router. A router whose errors may carry private data translates the
 * unexpected ones too, after logging what is safe, so the raw error never reaches the shared log.
 */
export function translateErrors(translate: ErrorTranslation): ErrorRequestHandler {
  // Express tells error middleware apart by its four parameters.
  return function translateApiErrors(error: unknown, req, _res, next) {
    if (error instanceof ApiError) {
      next(error);
      return;
    }
    let translated: ApiError | null | undefined;
    try {
      translated = translate(error, req);
    } catch (translateFailure) {
      next(translateFailure);
      return;
    }
    next(translated ?? error);
  };
}

/**
 * For endpoints whose errors may carry a player's private data: log only the event name, never
 * the error, and answer the common 500.
 */
export function quietErrors(eventName: (req: Request) => string): ErrorRequestHandler {
  return translateErrors((_error, req) => {
    DefaultLogger.error(`${eventName(req)} failed`);
    return new ApiError(500, INTERNAL_ERROR_BODY);
  });
}

/** Last middleware of the /api router. */
export function apiErrorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.status).json(error.body);
    return;
  }

  // A path Express could not decode (/api/x/%E0%A4%A) is the caller's mistake, not a failure.
  if (error instanceof URIError) {
    res.status(400).json({ error: "bad_request", message: "請求格式不正確" });
    return;
  }

  DefaultLogger.error(`[api] ${req.method} ${req.originalUrl}`, error);
  res.status(500).json(INTERNAL_ERROR_BODY);
}
