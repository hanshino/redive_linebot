import type { NextFunction, Request, Response } from "express";

/** Keeps every response below it, refusals included, out of shared and browser caches. */
export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.set("Cache-Control", "no-store");
  next();
}
