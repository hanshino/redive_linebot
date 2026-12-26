import type { FlexBubble } from ".";
import { flexAsset } from "../../util/flexAsset";
import {
  card,
  column,
  keyValue,
  openUri,
  primaryButton,
  progressBar,
  row,
  secondaryButton,
} from "../../util/flexKit";

export interface WelcomeCard {
  availableFunds: number;
  serverFunds: number;
  homeUri: string;
  manualUri: string;
  githubUri: string;
  bahamutUri: string;
}

export function generateWelcomeBubble({
  availableFunds,
  serverFunds,
  homeUri,
  manualUri,
  githubUri,
  bahamutUri,
}: WelcomeCard): FlexBubble {
  const funded = serverFunds === 0 ? 0 : Math.round((availableFunds / serverFunds) * 100);
  return card({
    title: "歡迎光臨布丁屋",
    hero: { type: "image", url: flexAsset("hubCommunity.jpg"), size: "full", aspectRatio: "3:1" },
    body: [
      column(
        [
          keyValue("伺服器資金", `${String(availableFunds)} / ${String(serverFunds)}`),
          progressBar(funded),
        ],
        { spacing: "sm" }
      ),
    ],
    actions: [
      primaryButton("使用手冊", openUri("使用手冊", manualUri), "book-open"),
      secondaryButton("首頁", openUri("首頁", homeUri), "house"),
      row(
        [
          secondaryButton("GitHub", openUri("GitHub", githubUri), "github"),
          secondaryButton("巴哈姆特", openUri("巴哈姆特", bahamutUri)),
        ],
        { spacing: "sm" }
      ),
    ],
  });
}
