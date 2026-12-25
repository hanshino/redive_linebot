import type { Request, Response } from "express";
import { envText } from "../../util/env";
import { requiredText } from "../../util/optionalText";

const ENV_BY_SIZE: ReadonlyMap<string, string> = new Map([
  ["compact", "LINE_LIFF_COMPACT_ID"],
  ["tall", "LINE_LIFF_TALL_ID"],
  ["full", "LINE_LIFF_FULL_ID"],
]);

/** API: GET /api/liff-ids?size= — the LIFF app of that size, or the default one. */
export function showId(req: Request, res: Response): void {
  const envName = ENV_BY_SIZE.get(requiredText(req.query["size"]).toLowerCase());
  const id = envName === undefined ? "" : envText(envName, "");
  res.json({ id: id === "" ? process.env["LINE_LIFF_ID"] : id });
}
