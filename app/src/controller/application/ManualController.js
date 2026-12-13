const config = require("config");
const redis = require("../../util/redis");
const { DefaultLogger } = require("../../util/Logger");

/**
 * GET /api/manual — the dynamic parts of the command manual.
 * Command syntax itself is static (frontend); this only carries what lives in
 * Redis / config: admin-defined aliases (`!alias`) and the gacha stone costs.
 */
exports.api = {
  async show(req, res) {
    try {
      const prefix = config.get("redis.prefix.alias");
      const keys = await redis.keys(`${prefix}:*`);
      const aliases = (
        await Promise.all(
          keys.map(async key => ({
            alias: key.slice(prefix.length + 1),
            command: await redis.get(key),
          }))
        )
      )
        .filter(a => a.alias && a.command)
        .sort((a, b) => a.alias.localeCompare(b.alias, "zh-Hant"));

      res.set("Cache-Control", "public, max-age=300");
      res.json({
        aliases,
        gacha: {
          pickupCost: config.get("gacha.pick_up_cost"),
          ensureCost: config.get("gacha.ensure_cost"),
        },
      });
    } catch (e) {
      DefaultLogger.error("[manual]", e);
      res.status(500).json({ message: "internal_error" });
    }
  },
};
