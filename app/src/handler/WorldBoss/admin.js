const CatalogService = require("../../service/WorldBossCatalogService");
const SeasonService = require("../../service/WorldBossSeasonService");
const { toApiDto, fail, parseId, parseUtcDate } = require(".");

function normalizeName(value, code) {
  if (typeof value !== "string") throw fail(code);
  const name = value.trim();
  if (!name || name.length > 64) throw fail(code);
  return name;
}

function seasonCreatePayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail("INVALID_NAME");
  const endTime = parseUtcDate(input.end_time);
  if (endTime.getTime() <= Date.now()) throw fail("INVALID_END_TIME");
  const payload = {
    name: normalizeName(input.name, "INVALID_NAME"),
    announcement: input.announcement ?? null,
    end_time: endTime,
  };
  if (Object.prototype.hasOwnProperty.call(input, "boss_ids")) payload.boss_ids = input.boss_ids;
  return payload;
}

function seasonUpdatePayload(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail("INVALID_NAME");
  const payload = {};
  if (Object.prototype.hasOwnProperty.call(input, "name")) {
    payload.name = normalizeName(input.name, "INVALID_NAME");
  }
  if (Object.prototype.hasOwnProperty.call(input, "announcement")) {
    payload.announcement = input.announcement ?? null;
  }
  if (Object.prototype.hasOwnProperty.call(input, "end_time")) {
    payload.end_time = parseUtcDate(input.end_time);
    if (payload.end_time.getTime() <= Date.now()) throw fail("INVALID_END_TIME");
  }
  if (Object.prototype.hasOwnProperty.call(input, "boss_ids")) payload.boss_ids = input.boss_ids;
  return payload;
}

exports.listBosses = async function (req, res) {
  res.json(toApiDto(await CatalogService.listBosses()));
};

exports.createBoss = async function (req, res) {
  // The catalog owns what a valid boss is (name, hp_weight).
  const id = await CatalogService.createBoss(req.body);
  res.status(201).json({ id });
};

exports.updateBoss = async function (req, res) {
  const affected = await CatalogService.updateBoss(parseId(req.params.id), req.body);
  if (!affected) return res.status(404).json({ error: "BOSS_NOT_FOUND" });
  res.json({});
};

exports.deleteBoss = async function (req, res) {
  const affected = await CatalogService.deleteBoss(parseId(req.params.id));
  if (!affected) return res.status(404).json({ error: "BOSS_NOT_FOUND" });
  res.json({});
};

exports.listSeasons = async function (req, res) {
  res.json(toApiDto(await SeasonService.listSeasons()));
};

exports.createSeason = async function (req, res) {
  const id = await SeasonService.createSeason(seasonCreatePayload(req.body));
  res.status(201).json({ id });
};

exports.updateSeason = async function (req, res) {
  await SeasonService.updateSeason(parseId(req.params.id), seasonUpdatePayload(req.body));
  res.json({});
};

exports.deleteSeason = async function (req, res) {
  await SeasonService.deleteSeason(parseId(req.params.id));
  res.json({});
};

exports.openSeason = async function (req, res) {
  res.json(toApiDto(await SeasonService.openSeason(parseId(req.params.id))));
};
