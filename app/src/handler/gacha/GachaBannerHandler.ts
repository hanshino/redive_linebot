import type { Request, Response } from "express";
import * as GachaBannerService from "../../service/gacha/GachaBannerService";
import { bodyFields } from "../../util/requestBody";

export const BANNER_NOT_FOUND = { message: "Banner 不存在" };

/** The banner of the request; the route has checked the id. */
function bannerId(req: Request): number {
  return Number(req.params["id"]);
}

/** The time a request names; an empty one is left as it came. */
function toDate(value: unknown): unknown {
  const named = (typeof value === "string" && value !== "") || typeof value === "number";
  return named && value !== 0 ? new Date(value) : value;
}

function toCharacterId(value: unknown): number {
  const id = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof id !== "number" || !Number.isInteger(id)) throw new TypeError("Invalid character id");
  return id;
}

function toCharacterIds(value: unknown): number[] {
  if (!Array.isArray(value)) throw new TypeError("characterIds must be a list");
  return value.map(toCharacterId);
}

/** Body: { name, type, rate_boost, cost, start_at, end_at, is_active, characterIds } */
function bannerFields(body: unknown): {
  banner: Readonly<Record<string, unknown>>;
  characterIds: unknown;
} {
  const { characterIds, ...fields } = bodyFields(body);
  return {
    banner: {
      ...fields,
      start_at: toDate(fields["start_at"]),
      end_at: toDate(fields["end_at"]),
    },
    characterIds,
  };
}

/** 取得所有 banner 列表（含 characterIds，後台列表直接顯示主打角色） */
export async function listBanners(_req: Request, res: Response): Promise<void> {
  res.json(await GachaBannerService.listBanners());
}

/** 取得單一 banner 詳情（含角色） */
export async function getBanner(req: Request, res: Response): Promise<void> {
  const banner = await GachaBannerService.findBanner(bannerId(req));
  if (!banner) {
    res.status(404).json(BANNER_NOT_FOUND);
    return;
  }
  res.json(banner);
}

/** 新增 banner；只有 rate_up 有關聯角色 */
export async function createBanner(req: Request, res: Response): Promise<void> {
  const { banner, characterIds = [] } = bannerFields(req.body);
  const featured = banner["type"] === "rate_up" ? toCharacterIds(characterIds) : [];
  res.json({ id: await GachaBannerService.createBanner(banner, featured) });
}

/** 更新 banner；沒有送 characterIds 就不動關聯角色 */
export async function updateBanner(req: Request, res: Response): Promise<void> {
  const { banner, characterIds } = bannerFields(req.body);
  await GachaBannerService.updateBanner(
    bannerId(req),
    banner,
    characterIds === undefined ? undefined : toCharacterIds(characterIds)
  );
  res.json({ success: true });
}

/** 刪除 banner */
export async function deleteBanner(req: Request, res: Response): Promise<void> {
  await GachaBannerService.deleteBanner(bannerId(req));
  res.json({ success: true });
}
