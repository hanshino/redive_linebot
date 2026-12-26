import { avatar, card, heading, note, primaryButton, row } from "../../util/flexKit";
import type { FlexBubble } from "../common";
import { PAPER, REWARD } from "../common/theme";

export interface RankupCard {
  beforeHeadImage: string;
  afterHeadImage: string;
  /** 升星 or 升滿星 */
  command: string;
  unitName: string;
}

/** 升星確認卡：前後頭像，以及複製執行指令的按鈕 */
export function generateRankupBubble({
  beforeHeadImage,
  afterHeadImage,
  command,
  unitName,
}: RankupCard): FlexBubble {
  return card({
    size: "kilo",
    title: `${command}確認`,
    body: [
      row(
        [
          avatar(beforeHeadImage, "72px", PAPER.line),
          { type: "text", text: "➜", size: "xl", color: PAPER.textMuted, flex: 0 },
          avatar(afterHeadImage, "72px", REWARD.main),
        ],
        { spacing: "lg", alignItems: "center", justifyContent: "center" }
      ),
      heading(unitName, "paper", { align: "center", size: "md" }),
      note("複製後貼到聊天室送出，就會執行", "paper", { align: "center" }),
    ],
    actions: [
      primaryButton("複製指令", {
        type: "clipboard",
        label: "複製指令",
        clipboardText: `!${command} ${unitName}`,
      }),
    ],
  });
}
