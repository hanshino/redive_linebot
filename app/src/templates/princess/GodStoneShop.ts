import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { FEATURE, PALETTE, SURFACE } from "../common/theme";

/** What the card of one item shows. */
export interface ShopItemCard {
  itemId: number;
  image: string | null;
  name: string;
  price: number;
  star: string;
}

const defaultHero: FlexNode = {
  type: "box",
  layout: "vertical",
  contents: [
    {
      type: "text",
      text: "尚未設定圖片",
      position: "absolute",
      size: "xl",
      color: SURFACE.textMuted,
      offsetTop: "45%",
      offsetStart: "30%",
    },
  ],
  height: "194px",
};

export function genShopItem({ itemId, image, name, price, star }: ShopItemCard): FlexBubble {
  const hero: FlexNode =
    image === null || image === ""
      ? defaultHero
      : {
          type: "image",
          url: image,
          size: "full",
          aspectRatio: "20:13",
          aspectMode: "cover",
        };

  return {
    type: "bubble",
    hero,
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: name,
              weight: "bold",
              size: "lg",
              flex: 2,
            },
            {
              type: "box",
              layout: "baseline",
              contents: Array.from({ length: 5 }, (_, i) => ({
                type: "icon",
                url:
                  Number(star) > i
                    ? "https://scdn.line-apps.com/n/channel_devcenter/img/fx/review_gold_star_28.png"
                    : "https://scdn.line-apps.com/n/channel_devcenter/img/fx/review_gray_star_28.png",
              })),
              flex: 1,
            },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          margin: "md",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "image",
                  url: "https://i.imgur.com/Xr1JU2z.png",
                  size: "xs",
                  flex: 1,
                },
                {
                  type: "text",
                  gravity: "center",
                  flex: 8,
                  contents: [
                    {
                      type: "span",
                      text: " ",
                    },
                    {
                      type: "span",
                      text: "x",
                    },
                    {
                      type: "span",
                      text: " ",
                    },
                    {
                      type: "span",
                      text: String(price),
                    },
                  ],
                },
              ],
            },
          ],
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
                  text: "交換",
                  align: "center",
                  color: PALETTE.white,
                },
              ],
              backgroundColor: FEATURE.godStone.main,
              paddingAll: "xl",
              cornerRadius: "md",
            },
          ],
          action: {
            type: "uri",
            uri: `${getLiffUri("full")}/bag?exchangeId=${String(itemId)}`,
          },
          paddingTop: "lg",
        },
      ],
    },
  };
}
