// LINE Flex bubble for the "you've hit Lv.100 but never passed a trial" reminder.
// Tone: gentle nudge — XP is capped, pick a trial to keep progressing.

import { heading, hint, steps } from "../../../util/flexKit";
import { type AnnouncedPlayer, type FlexAnnouncement, milestoneCard, playerName } from "./_shared";

export interface Lv100NoTrialCTAInput extends AnnouncedPlayer {
  prestigeCount: number;
  liffUri: string;
}

/** Build the Lv.100 "no passed trial" reminder flex. */
export function build({
  displayName,
  pictureUrl,
  prestigeCount,
  liffUri,
}: Lv100NoTrialCTAInput): FlexAnnouncement {
  const safeName = playerName(displayName);
  const isFirst = !Number.isInteger(prestigeCount) || prestigeCount === 0;
  return {
    altText: `${safeName} 已達 Lv.100 但尚未通過任何試煉，請前往 LIFF 挑選試煉`,
    contents: milestoneCard({
      displayName: safeName,
      pictureUrl,
      level: 100,
      headline: "🪧 但是，少了試煉",
      subtitle: isFirst ? "等級已封頂，但你還沒挑過任何試煉" : "新一輪等級已封頂，請挑選下一個試煉",
      body: [
        hint("⚠️ XP 已封頂，多餘訊息不再累計", "stage"),
        heading("為什麼要試煉？", "stage"),
        steps(
          [
            "通過任一試煉才能進行轉生",
            "試煉期間 60 天，XP 同時計入等級與進度",
            "選擇試煉後，下次滿等再回來領祝福",
          ],
          "stage"
        ),
      ],
      button: { text: "前往挑選試煉", uri: liffUri },
    }),
  };
}
