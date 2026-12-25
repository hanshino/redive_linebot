const path = require("path");
const { openSqlite } = require("../../util/sqlite");
const rediveTW = openSqlite(path.join(process.cwd(), "assets", "redive_tw.db"));
const config = require("config");
const { format } = require("util");
const { text } = require("../../lib/bot");
const i18n = require("../../util/i18n");
const characterTemplate = require("../../templates/princess/Character");
const CharacterService = require("../../service/CharacterService");

const showFullRankupManual = context =>
  context.replyText(i18n.__("message.character.full_rank_up_manual"));
const showRankupManual = context => context.replyText(i18n.__("message.character.rank_up_manual"));

exports.router = [
  text(/^[!#/]升星\s(?<name>\S+)$/, rankup),
  text(/^[!#/]升星$/, showRankupManual),
  text(/^[!#/]升滿星\s(?<name>\S+)$/, fullRankup),
  text(/^[!#/]升滿星$/, showFullRankupManual),
];

const RANK_UP_ERRORS = {
  not_found: "message.character.not_found",
  multiple_found: "message.character.multiple_found",
  rank_max: "message.character.rank_max",
  not_enough_stone: "message.character.not_enough_money",
  // Someone already ranked this character up between the quote and the payment.
  changed: "message.character.rank_max",
};

/**
 * 升星 / 升滿星。"#升星 名稱" 顯示確認卡，"!升星 名稱" 才真的執行。
 * @param {import ("../../lib/bot").LineContext} context
 * @param {import ("../../lib/bot").Props} props
 * @param {Boolean} full 是否一次升到滿星
 */
async function handleRankUp(context, props, full) {
  const { name } = props.match.groups;
  const { userId } = context.event.source;
  const confirmed = context.event.message.text.startsWith("!");
  const command = full ? "升滿星" : "升星";

  let result;
  try {
    result = confirmed
      ? await CharacterService.rankUp({ userId, name, full })
      : await CharacterService.quoteRankUp({ userId, name, full });
  } catch (e) {
    console.error(e);
    return context.replyText(
      i18n.__("message.error_contact_admin", { user_id: userId, error_key: "rank_up" })
    );
  }

  if (RANK_UP_ERRORS[result.status]) {
    return context.replyText(i18n.__(RANK_UP_ERRORS[result.status]));
  }

  const { character, fromStar, toStar, cost } = result;
  const messageKey = full ? "message.character.full_rank_up" : "message.character.rank_up";

  if (result.status === "quote") {
    context.replyFlex(
      "升星確認",
      characterTemplate.generateRankupBubble({
        beforeHeadImage: convertUrl(character.headImage, fromStar),
        afterHeadImage: convertUrl(character.headImage, toStar),
        command,
        unitName: character.name,
      })
    );
    return context.replyText(
      i18n.__(`${messageKey}_confirm`, { cost, name: character.name, rank: toStar })
    );
  }

  context.replyText(i18n.__(`${messageKey}_success`, { name: character.name, rank: toStar }), {
    sender: {
      name: character.name,
      iconUrl: convertUrl(character.headImage, toStar),
    },
  });
}

function fullRankup(context, props) {
  return handleRankUp(context, props, true);
}

function rankup(context, props) {
  return handleRankUp(context, props, false);
}

/**
 * 取得角色資料
 * @returns {Promise<{unit_id: number, unit_name: string, rarity: number}[]>}
 */
async function getAllCharacter() {
  return await rediveTW("unit_profile").select("unit_id", "unit_name");
}

function convertUrl(url, rarity) {
  // 如果給的 rarity 是 2 或 4，則推算到最近的合法稀有度
  if (rarity === 2) {
    rarity = 1;
  } else if (rarity === 4 || rarity === 5) {
    rarity = 3;
  }

  // 稀有度只接受 1, 3, 6
  if (![1, 3, 6].includes(rarity)) {
    throw new Error("稀有度必須是 1, 3, 或 6");
  }

  // 找到角色編號部分，假設是以 / 分隔的，並且在最後一個段落
  let parts = url.split("/");
  let fileName = parts[parts.length - 1];

  // 提取角色編號部分 (例如 100511)，去除圖片的副檔名 .png
  let characterId = fileName.split(".")[0];

  // 修改角色編號的第五碼，假設是從 0 開始的第 4 個字元
  let newCharacterId = characterId.slice(0, 4) + rarity + characterId.slice(5);

  // 構建新的檔案名稱
  let newFileName = newCharacterId + ".png";

  // 替換新的檔案名稱
  parts[parts.length - 1] = newFileName;

  // 返回新的 URL
  let newUrl = parts.join("/");
  return newUrl;
}

async function getCharacterImages() {
  const characters = await getAllCharacter();
  return characters.map(character => {
    const { unit_id: unitId, rarity, unit_name: unitName } = character;
    // 角色圖片編號為角色編號 + 10 * 角色稀有度(3 or 6)
    const picUnitId = unitId + (rarity === 6 ? 6 : 3) * 10;
    return {
      unitId,
      unitName,
      fullImage: format(config.get("princess.character.full_image"), picUnitId),
      headImage: format(config.get("princess.character.head_image"), picUnitId),
    };
  });
}

exports.api = {
  getCharacterImages: (req, res) => getCharacterImages().then(images => res.json(images)),
};
