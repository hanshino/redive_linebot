import type { Request, Response } from "express";
import * as StoneStatement from "../../service/stone/StoneStatement";
import { ApiError } from "../../util/ApiError";
import { callerOf } from "../../util/sessionProfile";

const refuse = (message: string): ApiError => new ApiError(400, { message });

function monthOf(req: Request): string {
  const { month } = req.params;
  if (!StoneStatement.isMonth(month)) throw refuse("month must be YYYY-MM");
  return month;
}

// API: GET /api/me/stones
export async function overview(req: Request, res: Response): Promise<void> {
  res.json(await StoneStatement.overview(callerOf(req).userId));
}

// API: GET /api/me/stones/:month/categories
export async function categories(req: Request, res: Response): Promise<void> {
  res.json(await StoneStatement.categoriesOf(callerOf(req).userId, monthOf(req)));
}

// API: GET /api/me/stones/:month/entries?category=&before=
export async function entries(req: Request, res: Response): Promise<void> {
  const month = monthOf(req);
  const { category, before } = req.query;
  if (category !== undefined && !StoneStatement.isCategory(category)) {
    throw refuse("unknown category");
  }
  if (before !== undefined && (typeof before !== "string" || !/^\d{1,18}$/.test(before))) {
    throw refuse("before must be an entry id");
  }
  res.json(
    await StoneStatement.listEntries(callerOf(req).userId, {
      month,
      ...(category !== undefined && { category }),
      ...(before !== undefined && { before }),
    })
  );
}
