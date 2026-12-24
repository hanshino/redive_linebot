"use strict";

/**
 * The one place an /api failure becomes an HTTP response.
 *
 * Handlers return data or throw. A domain that answers its own errors with a specific status
 * and body declares that as a translation (`translateErrors`) on its router; everything else
 * is an unexpected failure and gets the same 500 body. Express 5 forwards a rejected async
 * handler here, so handlers need no wrapper and no try/catch of their own.
 */

const INTERNAL_ERROR_BODY = Object.freeze({
  error: "internal_error",
  message: "系統忙碌中，請稍後再試",
});

/** A failure whose HTTP status and JSON body are already decided. */
class ApiError extends Error {
  /**
   * @param {number} status
   * @param {Object} body JSON body sent as is
   */
  constructor(status, body) {
    super((body && (body.message || body.error || body.code)) || `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

/**
 * Error middleware for one router: `translate(error, req)` returns the ApiError a domain error
 * stands for, or nothing to leave the error as it is. A router whose errors may carry private
 * data translates the unexpected ones too, after logging what is safe, so the raw error never
 * reaches the shared log.
 * @param {(error: Error, req: import("express").Request) => (ApiError|undefined|null)} translate
 */
function translateErrors(translate) {
  // Express tells error middleware apart by its four parameters.
  return function translateApiErrors(error, req, res, next) {
    if (error instanceof ApiError) return next(error);
    let translated;
    try {
      translated = translate(error, req);
    } catch (translateFailure) {
      return next(translateFailure);
    }
    return next(translated || error);
  };
}

/**
 * Last middleware of the /api router.
 */
function apiErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    return res.status(error.status).json(error.body);
  }

  // A path Express could not decode (/api/x/%E0%A4%A) is the caller's mistake, not a failure.
  if (error instanceof URIError) {
    return res.status(400).json({ error: "bad_request", message: "請求格式不正確" });
  }

  console.error(`[api] ${req.method} ${req.originalUrl}`, error);
  return res.status(500).json(INTERNAL_ERROR_BODY);
}

module.exports = { ApiError, translateErrors, apiErrorHandler, INTERNAL_ERROR_BODY };
