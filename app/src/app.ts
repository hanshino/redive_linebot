import axios from "axios";
import { CustomerOrderBased, OrderBased } from "./controller/command/CommandController";
import { interactWithBot, Nothing } from "./controller/ai/ConversationController";
import { GlobalOrderBase } from "./controller/command/GlobalOrderController";
import { recordSession } from "./controller/ai/OpenaiController";
import { HandlePostback } from "./controller/command/PostbackController";
import { lineEvent } from "./controller/system/LineEventController";
import { chain } from "./lib/bot";
import { alias } from "./middleware/alias";
import { config } from "./middleware/config";
import { transfer } from "./middleware/dcWebhook";
import { recordLatestGroupUser } from "./middleware/latestGroupUser";
import { setProfile } from "./middleware/profile";
import { rateLimit } from "./middleware/rateLimit";
import { statistics } from "./middleware/statistics";
import { umamiTrack } from "./middleware/umamiTrack";
import { withTiming, wrapChain } from "./util/timing";

axios.defaults.timeout = 5000;

/** The entry of every LINE event. The order of the chain is behaviour. */
export function App(): unknown {
  return wrapChain(
    chain([
      withTiming("setProfile", setProfile),
      withTiming("statistics", statistics),
      withTiming("recordLatestGroupUser", recordLatestGroupUser),
      withTiming("lineEvent", lineEvent),
      withTiming("config", config),
      withTiming("transfer", transfer),
      withTiming("HandlePostback", HandlePostback),
      withTiming("rateLimit", rateLimit),
      withTiming("alias", alias),
      withTiming("umamiTrack", umamiTrack),
      withTiming("GlobalOrderBase", GlobalOrderBase),
      withTiming("OrderBased", OrderBased),
      withTiming("CustomerOrderBased", CustomerOrderBased),
      withTiming("interactWithBot", interactWithBot),
      withTiming("recordSession", recordSession),
      Nothing,
    ])
  );
}
