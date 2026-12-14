const mysql = require("../../util/mysql");
const { getLiffUri } = require("../../templates/common");
const { SEMANTIC, SURFACE } = require("../../templates/common/theme");

// Safe to send into a group: the card is only a doorway, every personal number stays in LIFF.
exports.showEntry = context =>
  context.replyFlex("年度回顧", {
    type: "bubble",
    size: "kilo",
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      contents: [
        { type: "text", text: "年度回顧", weight: "bold", size: "lg", color: SURFACE.text },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "md",
      contents: [
        {
          type: "button",
          style: "primary",
          color: SEMANTIC.primary.main,
          height: "sm",
          action: { type: "uri", label: "打開我的回顧", uri: getLiffUri("full", "/recap") },
        },
      ],
    },
  });

// API: GET /api/me/recap — the caller's most recent recap, built by bin/YearRecapBuild.js.
exports.apiGetLatest = async (req, res) => {
  try {
    const row = await mysql("year_recap")
      .where({ user_id: req.profile.userId })
      .orderBy("year", "desc")
      .first("year", "payload");
    if (!row) return res.status(404).json({ error: "not_found" });
    const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    res.json({ year: row.year, ...payload });
  } catch (e) {
    console.error("[me/recap]", e);
    res.status(500).json({ error: "internal_error" });
  }
};
