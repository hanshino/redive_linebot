import type { FlexBubble } from "../common";
import { PALETTE, SEMANTIC, SURFACE } from "../common/theme";

export interface RankupCard {
  beforeHeadImage: string;
  afterHeadImage: string;
  /** 升星 or 升滿星 */
  command: string;
  unitName: string;
}

/** 升星確認卡：前後頭像，以及複製執行指令的按鈕 */
export const generateRankupBubble = ({
  beforeHeadImage,
  afterHeadImage,
  command,
  unitName,
}: RankupCard): FlexBubble => ({
  type: "bubble",
  body: {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "image",
            url: beforeHeadImage,
          },
          {
            type: "box",
            layout: "vertical",
            contents: [
              {
                type: "image",
                url: "https://i.imgur.com/LTggbcZ.jpeg",
                size: "xs",
              },
              {
                type: "text",
                text: "→→→",
                align: "center",
                weight: "bold",
                size: "xs",
              },
            ],
            paddingTop: "lg",
          },
          {
            type: "image",
            url: afterHeadImage,
          },
        ],
        spacing: "md",
        justifyContent: "center",
      },
      {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "點我複製指令",
            align: "center",
            weight: "bold",
            size: "lg",
            color: PALETTE.white,
          },
        ],
        backgroundColor: SEMANTIC.primary.main,
        cornerRadius: "md",
        paddingAll: "lg",
        margin: "lg",
        action: {
          type: "clipboard",
          clipboardText: `!${command} ${unitName}`,
        },
      },
    ],
    backgroundColor: SURFACE.bgAlt,
    cornerRadius: "md",
  },
});
