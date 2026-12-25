import type { FlexBubble } from "../common";
import { OVERLAY, PALETTE } from "../common/theme";

export function generateManagePlaceBubble(liffUri: string): FlexBubble {
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "image",
          url: "https://i.imgur.com/5pcsFME.jpg",
          size: "4xl",
          aspectMode: "cover",
          aspectRatio: "2:3",
          gravity: "top",
        },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "text",
                  text: "管理員頁面",
                  size: "xl",
                  color: PALETTE.white,
                  weight: "bold",
                },
                {
                  type: "box",
                  layout: "horizontal",
                  contents: [
                    {
                      type: "button",
                      action: {
                        type: "uri",
                        label: "指令管理",
                        uri: `${liffUri}/admin/global-order`,
                      },
                      style: "secondary",
                    },
                    {
                      type: "button",
                      action: {
                        type: "uri",
                        label: "卡池管理",
                        uri: `${liffUri}/admin/gacha-pool`,
                      },
                      style: "secondary",
                    },
                  ],
                  paddingAll: "2px",
                  spacing: "md",
                },
              ],
            },
          ],
          offsetBottom: "0px",
          offsetStart: "0px",
          offsetEnd: "0px",
          backgroundColor: OVERLAY.scrimCyan,
          paddingAll: "20px",
          paddingTop: "18px",
          position: "absolute",
        },
      ],
      paddingAll: "0px",
    },
  };
}
