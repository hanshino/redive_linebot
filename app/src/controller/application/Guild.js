const GuildModel = require("../../model/application/Guild");
const line = require("../../util/line");

exports.api = {};

exports.api.getGuildSummarys = (req, res) => {
  const { userId } = req.profile;

  getGuildListByUser(userId)
    .then(summarys => res.json(summarys))
    .catch(err => {
      console.error(err);
      res.status(400).json({ message: "Bad Request." });
    });
};

exports.api.getGuildSummary = async (req, res) => {
  const { guildId } = req.params;

  try {
    const result = {
      ...(await line.getGroupSummary(guildId)),
      ...(await line.getGroupCount(guildId)),
    };

    res.json(result);
  } catch {
    res.status(404).json({ message: "Not Found." });
  }
};

/**
 * 取得用戶群組列表
 * @param {String} userId
 */
async function getGuildListByUser(userId) {
  var GuildInfo = await GuildModel.fetchGuildInfoByUser(userId);
  var results = await Promise.allSettled(GuildInfo.map(info => line.getGroupSummary(info.groupId)));
  // 帶上我在這群的發言數與最後發言時間；最近有說話的群排前面
  return results
    .map((r, i) => ({ r, info: GuildInfo[i] }))
    .filter(({ r }) => r.status === "fulfilled" && r.value.message === undefined)
    .map(({ r, info }) => ({
      ...r.value,
      speakTimes: Number(info.speakTimes) || 0,
      lastSpeakTS: info.lastSpeakDTM ? new Date(info.lastSpeakDTM).getTime() : null,
    }))
    .sort((a, b) => (b.lastSpeakTS ?? 0) - (a.lastSpeakTS ?? 0));
}

exports.getGuildListByUser = getGuildListByUser;
