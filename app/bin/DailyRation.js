const moment = require("moment");
const SubscribeCard = require("../src/model/application/SubscribeCard");
const SubscribeUser = require("../src/model/application/SubscribeUser");
const SubscribeJobLog = require("../src/model/application/SubscribeJobLog");
const StoneLedger = require("../src/service/StoneLedger");
const { get } = require("lodash");
const { CustomLogger } = require("../src/util/Logger");
const processKeys = [
  SubscribeCard.key.month,
  SubscribeCard.key.season,
  SubscribeCard.key.month_plus,
];

async function main() {
  for (const key of processKeys) {
    await handleUser(key);
  }
}

async function handleUser(key) {
  const now = moment();
  if (!processKeys.includes(key)) {
    throw new Error("key is not valid");
  }
  const users = await SubscribeUser.getDailyRation({
    key,
    now,
  }).select({ userId: "user_id" });

  if (users.length === 0) {
    CustomLogger.info(`No user to handle for key: ${key}`);
    return;
  }

  const userIds = users.map(user => get(user, "userId"));

  const card = await SubscribeCard.first({
    filter: { key },
  });

  if (!card) {
    CustomLogger.error(`No card found for key: ${key}`);
    return;
  }

  const effects = get(card, "effects", []);
  const effect = effects.find(item => item.type === "daily_ration");

  if (!effect) {
    CustomLogger.error("No daily ration effect found");
    return;
  }

  // effects is JSON: tolerate a numeric string, the 帳本 only takes integers.
  const rewardCount = Number(get(effect, "value", 0));

  if (rewardCount === 0) {
    CustomLogger.error("No reward count found");
    return;
  }

  // type key 與 SubscribeJobLog.type 的既有慣例一致：`${key}_daily_ration`。
  // processKeys 內每個 key 都對應到 SubscribeJobLog.type 裡的一個常數，見該檔。
  const type = SubscribeJobLog.type[`${key}_daily_ration`];

  for (const userId of userIds) {
    try {
      // The job-log row and the 分錄 commit together: a retry after a crash cannot grant twice.
      await SubscribeJobLog.connection.transaction(async trx => {
        await SubscribeJobLog.knex.insert({ user_id: userId, type }).transacting(trx);
        await StoneLedger.grant({
          userId,
          amount: rewardCount,
          kind: "daily_ration",
          ref: key,
          trx,
        });
      });

      CustomLogger.info(`User ${userId} handled`);
    } catch (error) {
      CustomLogger.error(`User ${userId} handle failed`);
      CustomLogger.error(error);
    }
  }
}

module.exports = main;

if (require.main === module) {
  main().then(() => process.exit(0));
}
