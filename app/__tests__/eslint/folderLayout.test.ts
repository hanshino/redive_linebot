import path from "node:path";
import { Linter } from "eslint";

// The entry eslint/architecture.js ships, so the lists there are what is tested.
const layout = jest
  .requireActual<Linter.Config[]>("../../eslint/architecture")
  .filter(entry => entry.rules?.["arch/folder-layout"] !== undefined);

const appRoot = path.resolve(__dirname, "../..");
const linter = new Linter({ cwd: appRoot });

function messageIds(file: string): (string | undefined)[] {
  return linter
    .verify("export {};\n", layout, { filename: path.join(appRoot, file) })
    .map(message => message.messageId ?? message.message);
}

describe("arch/folder-layout", () => {
  it.each([
    "src/controller/janken/JankenController.ts",
    "src/controller/command/orderReply.ts",
    "src/handler/worldboss/WorldBossPublicHandler.ts",
    "src/router/race/raceRouter.ts",
    "src/router/api.ts",
    "src/controller/common/tracked.ts",
    "src/service/stone/StoneLedgerService.ts",
    "src/service/chatlevel/chatXp/pipeline.ts",
    "src/service/janken/__tests__/JankenService.elo.test.ts",
    "src/model/queryBuilder.ts",
    "src/model/__tests__/queryBuilder.test.ts",
    "src/templates/common/theme.ts",
    "src/util/anything.ts",
    "src/util/ApiError.ts",
    "src/middleware/rateLimit.ts",
    "src/lib/bot/native/stateStore.ts",
    "bin/DailyCleanup.ts",
    "__tests__/api/me.test.ts",
    "__tests__/api/admin/gacha-pool.test.ts",
    "__tests__/setup.ts",
  ])("accepts %s", file => {
    expect(messageIds(file)).toEqual([]);
  });

  it.each([
    ["src/service/NewService.ts", "root"],
    ["src/service/__tests__/NewService.test.ts", "domain"],
    ["src/controller/application/NewController.ts", "domain"],
    ["src/service/casino/CasinoService.ts", "domain"],
    ["src/controller/janken/Janken.ts", "name"],
    ["src/controller/common/Tracked.ts", "name"],
    ["src/handler/janken/index.ts", "name"],
    ["src/service/stone/StoneLedger.ts", "name"],
    ["src/service/topic/dictionary.seed.ts", "name"],
    ["src/service/gacha/_shared.ts", "name"],
    ["src/util/Logger.ts", "name"],
    ["src/middleware/RateLimit.ts", "name"],
    ["src/lib/bot/native/state-store.ts", "name"],
    ["bin/dailyCleanup.ts", "name"],
    ["__tests__/api/Profile.test.ts", "name"],
    ["src/router/janken/Janken.ts", "name"],
    ["src/model/user/UserModel.ts", "name"],
    ["src/__tests__/helpers/fixture.ts", "testPlace"],
    ["__tests__/service/New.test.ts", "testPlace"],
  ])("rejects %s (%s)", (file, messageId) => {
    expect(messageIds(file)).toEqual([messageId]);
  });
});
