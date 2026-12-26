import { card, chip, column, heading, note, openUri, primaryButton, row } from "../../util/flexKit";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { MEDAL, PAPER, REWARD } from "../common/theme";

/** What the card of one item shows. */
export interface ShopItemCard {
  itemId: number;
  image: string | null;
  name: string;
  price: number;
  star: string;
}

const MAX_STAR = 5;

function hero(image: string | null): FlexNode {
  if (image === null || image === "") {
    return column([note("尚未設定圖片", "paper", { align: "center" })], {
      height: "170px",
      justifyContent: "center",
      backgroundColor: PAPER.inset,
    });
  }
  return { type: "image", url: image, size: "full", aspectRatio: "20:13", aspectMode: "cover" };
}

function stars(star: string): FlexNode {
  const lit = Math.max(0, Math.min(MAX_STAR, Number(star)));
  const spans = [
    { text: "★".repeat(lit), color: MEDAL.gold },
    { text: "★".repeat(MAX_STAR - lit), color: PAPER.line },
  ].filter(({ text }) => text !== "");
  return {
    type: "text",
    size: "sm",
    gravity: "center",
    flex: 1,
    contents: spans.map(span => ({ type: "span", ...span })),
  };
}

export function genShopItem({ itemId, image, name, price, star }: ShopItemCard): FlexBubble {
  return card({
    size: "kilo",
    title: "女神石商店",
    hero: hero(image),
    body: [
      heading(name, "paper", { size: "md", wrap: true }),
      row([stars(star), chip(`💎 ${price.toLocaleString("en-US")}`, REWARD.bg, REWARD.ink)], {
        alignItems: "center",
      }),
    ],
    actions: [
      primaryButton(
        "交換",
        openUri("交換", `${getLiffUri("full")}/bag?exchangeId=${String(itemId)}`)
      ),
    ],
  });
}
