const axios = require("axios").default;
const { URLSearchParams } = require("url");

exports.webhook = {};

// Only real Discord webhook URLs: the bot must never POST to an arbitrary URL a user supplies.
const DISCORD_WEBHOOK =
  /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
exports.webhook.isValid = url => typeof url === "string" && DISCORD_WEBHOOK.test(url);

exports.webhook.test = webhook => {
  return webhookSend(webhook, {
    content: "Webhook 連動測試",
    username: "Re:Dive 機器人",
  });
};

exports.webhook.send = webhookSend;

/**
 * 發送webhook訊息
 * @param {String} webhook
 * @param {Object} objData
 * @param {String} objData.content
 * @param {String=} objData.username
 * @param {String=} objData.avatar_url
 */
function webhookSend(webhook, objData) {
  if (!exports.webhook.isValid(webhook)) return Promise.resolve(false);
  const params = new URLSearchParams();
  Object.keys(objData).forEach(key => params.append(key, objData[key]));

  return axios
    .post(webhook, params, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    })
    .then(() => {
      return true;
    })
    .catch(err => {
      console.error(err);
      return false;
    });
}
