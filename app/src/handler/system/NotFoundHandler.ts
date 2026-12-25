import type { Request, Response } from "express";

/** The answer to an /api path no route takes. */
export function invalidApiUrl(_req: Request, res: Response): void {
  res.status(404).json({ message: "invalid api url." });
}
