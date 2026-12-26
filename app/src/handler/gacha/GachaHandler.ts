import type { Request, Response } from "express";
import * as GachaPoolService from "../../service/gacha/GachaPoolService";
import * as GachaRankService from "../../service/gacha/GachaRankService";
import { ApiError } from "../../util/ApiError";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { bodyFields } from "../../util/requestBody";

const ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  "name",
  "headimage_url",
  "star",
  "rate",
  "is_princess",
  "tag",
]);
const REQUIRED_FIELD_COUNT = 5;
const STARS: ReadonlySet<unknown> = new Set([1, 2, 3, "1", "2", "3"]);

const refuse = (message: string): ApiError => new ApiError(400, { message });

function validateRate(value: unknown): void {
  const rate = parseFloat(String(value));
  if (Number.isNaN(rate) || rate < 0) throw refuse("rate must be a valid number >= 0");
}

/** Checks every spelling of `star` that was sent: the model takes field names in any letter case. */
function validateStar(fields: Record<string, unknown>, { required }: { required: boolean }): void {
  const sent = Object.entries(fields).filter(([name]) => name.toLowerCase() === "star");
  if ((required && sent.length === 0) || !sent.every(([, value]) => STARS.has(value))) {
    throw refuse("star must be 1, 2 or 3");
  }
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== "string") throw new TypeError("headimage_url must be text");
  const cleaned = url
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .trim();
  if (!cleaned.startsWith("https://")) throw refuse("headimage_url must start with https://");
  return cleaned;
}

/** The fields of `data` a character has, under the names they were sent with. */
function characterFields(data: unknown): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(bodyFields(data)).filter(([name]) => ALLOWED_FIELDS.has(name.toLowerCase()))
  );
}

/** Cleans the image address, when one was sent. */
function withCleanImageUrl(fields: Record<string, unknown>): Record<string, unknown> {
  const name = Object.keys(fields).find(key => key.toLowerCase() === "headimage_url");
  if (name === undefined) return fields;
  const url = fields[name];
  if (url === "" || url === null || url === false || url === 0) return fields;
  return { ...fields, [name]: sanitizeImageUrl(url) };
}

/** 後台的角色卡池 */
export async function showGachaPool(_req: Request, res: Response): Promise<void> {
  res.json(await GachaPoolService.listCharacters());
}

export async function updateCharacter(req: Request, res: Response): Promise<void> {
  const { id, data } = bodyFields(req.body);
  if (typeof id !== "string" && typeof id !== "number") throw refuse("Parameter id missing");
  if (data === undefined) throw refuse("Parameter data missing");

  const fields = characterFields(data);
  if (fields["rate"] !== undefined) validateRate(fields["rate"]);
  validateStar(fields, { required: false });

  await GachaPoolService.updateCharacter(id, withCleanImageUrl(fields));
  res.json({});
}

export async function insertCharacter(req: Request, res: Response): Promise<void> {
  const data: unknown = req.body;
  if (data === undefined) throw refuse("Parameter data missing");

  const fields = characterFields(data);
  if (Object.keys(fields).length < REQUIRED_FIELD_COUNT) throw refuse("Parameter Leak");
  validateRate(fields["rate"]);
  validateStar(fields, { required: true });

  await GachaPoolService.insertCharacter(withCleanImageUrl(fields));
  res.json({});
}

export async function deleteCharacter(req: Request, res: Response): Promise<void> {
  await GachaPoolService.deleteCharacter(String(req.params["id"]));
  res.json({});
}

/** 轉蛋蒐集排行（公開 API 不回 LINE userId） */
export async function showGachaRank(req: Request, res: Response): Promise<void> {
  const type = parseInt(String(req.params["type"]));
  res.json(await GachaRankService.getPublicCollectedRank(type));
}

/** 女神石排行（公開 API 不回 LINE userId） */
export async function showGodStoneRank(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await GachaRankService.getPublicStoneRank());
  } catch (error) {
    DefaultLogger.warn(error);
    res.status(400).json({ message: errorInfo(error).message });
  }
}
