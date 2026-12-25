// Calls handlers the way the /api router does: what a handler throws goes through the router's
// error translation and the API error handler, so a test can assert on the response.
import type { Request, Response } from "express";
import {
  apiErrorHandler,
  translateErrors,
  type ErrorTranslation,
} from "../../src/middleware/apiError";

/** A handler as a test calls it: with whatever stands in for the request and the response. */
export type TestHandler = (req?: unknown, res?: unknown) => Promise<unknown>;

type Handler = (req: Request, res: Response) => unknown;

type ThroughApi<Handlers> = {
  [Name in keyof Handlers]: Handlers[Name] extends (...args: never[]) => unknown
    ? TestHandler
    : Handlers[Name];
};

function wrap(handler: Handler, toApiError?: ErrorTranslation): TestHandler {
  return async (req, res) => {
    const noRequest: unknown = {};
    const request = (req ?? noRequest) as Request;
    const response = res as Response;
    try {
      return await handler(request, response);
    } catch (error) {
      const respond = (translated: unknown): void => {
        apiErrorHandler(translated, request, response, () => undefined);
      };
      if (toApiError) translateErrors(toApiError)(error, request, response, respond);
      else respond(error);
      return undefined;
    }
  };
}

/**
 * @param handlers a handler module (or its `api` object)
 * @param toApiError the error translation its router declares
 */
export function throughApi<Handlers extends object>(
  handlers: Handlers,
  toApiError?: ErrorTranslation
): ThroughApi<Handlers> {
  return Object.fromEntries(
    Object.entries(handlers).map(([name, value]: [string, unknown]) => [
      name,
      typeof value === "function" ? wrap(value as Handler, toApiError) : value,
    ])
  ) as ThroughApi<Handlers>;
}
