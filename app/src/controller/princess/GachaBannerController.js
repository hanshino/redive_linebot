const GachaBanner = require("../../model/princess/GachaBanner");
const GachaBannerService = require("../../service/GachaBannerService");

/**
 * 取得所有 banner 列表（含 characterIds，後台列表直接顯示主打角色）
 */
async function listBanners(req, res) {
  const banners = await GachaBanner.allWithCharacterIds({
    order: [{ column: "start_at", direction: "desc" }],
  });
  res.json(banners);
}

/**
 * 取得單一 banner 詳情（含角色）
 */
async function getBanner(req, res) {
  const { id } = req.params;
  const banner = await GachaBanner.findWithCharacters(parseInt(id));
  if (!banner) {
    return res.status(404).json({ message: "Banner 不存在" });
  }
  res.json(banner);
}

/**
 * 新增 banner
 * body: { name, type, rate_boost, cost, start_at, end_at, is_active, characterIds }
 */
async function createBanner(req, res) {
  const { characterIds = [], ...bannerData } = req.body;
  if (bannerData.start_at) bannerData.start_at = new Date(bannerData.start_at);
  if (bannerData.end_at) bannerData.end_at = new Date(bannerData.end_at);
  const id = await GachaBanner.create(bannerData);

  if (bannerData.type === "rate_up" && characterIds.length > 0) {
    await GachaBannerService.setBannerCharacters(id, characterIds);
  }

  res.json({ id });
}

/**
 * 更新 banner
 * body: { name, type, rate_boost, cost, start_at, end_at, is_active, characterIds }
 */
async function updateBanner(req, res) {
  const { id } = req.params;
  const { characterIds, ...bannerData } = req.body;
  if (bannerData.start_at) bannerData.start_at = new Date(bannerData.start_at);
  if (bannerData.end_at) bannerData.end_at = new Date(bannerData.end_at);

  await GachaBanner.update(parseInt(id), bannerData);

  if (characterIds !== undefined) {
    await GachaBannerService.setBannerCharacters(parseInt(id), characterIds);
  }

  res.json({ success: true });
}

/**
 * 刪除 banner（cascade 會自動刪除關聯角色）
 */
async function deleteBanner(req, res) {
  const { id } = req.params;
  await GachaBanner.delete(parseInt(id));
  res.json({ success: true });
}

module.exports = {
  listBanners,
  getBanner,
  createBanner,
  updateBanner,
  deleteBanner,
};
