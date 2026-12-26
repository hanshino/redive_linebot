import type { BotState } from "./src/lib/bot/native/context";

// State TTL is 3600 seconds, configured in src/lib/bot/native/stateStore.ts.
export const initialState: BotState = {
  userDatas: {},
  groupDatas: {},
  sentCoolDown: {},
  guildConfig: {
    Battle: "Y",
    PrincessCharacter: "Y",
    CustomerOrder: "Y",
    GlobalOrder: "Y",
    Gacha: "Y",
    PrincessInformation: "Y",
  },
  arena: {},
};
