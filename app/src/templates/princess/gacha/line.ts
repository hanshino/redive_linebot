import { chunk } from "lodash";
import type { FlexBubble, FlexNode } from "../../common";
import { OVERLAY, PALETTE, RARITY, SEMANTIC, SURFACE } from "../../common/theme";

/** 星數 → 數量 */
type RareCount = Readonly<Record<string, number>>;

export interface GachaResult {
  rewards: readonly { imageUrl: string }[];
  tag: string | undefined;
  rareCount: RareCount;
  hasCooldown: boolean;
}

export interface DailyGachaInfo {
  newCharacters: readonly { name: string }[];
  collectedCount: number;
  allCount: number | string;
  gainGodStoneAmount: number;
  /** 擁有女神石 */
  ownGodStone: number;
  /** 消耗女神石 */
  costGodStone: number;
}

const IMAGES_PER_ROW = 5;

/** 產出轉蛋頭像框 */
function genGachaContent(rewards: GachaResult["rewards"]): FlexNode {
  const images = rewards.map(({ imageUrl }) => ({ type: "image", url: imageUrl, size: "xs" }));
  return {
    type: "box",
    layout: "vertical",
    spacing: "sm",
    contents: chunk(images, IMAGES_PER_ROW).map(contents => ({
      type: "box",
      layout: "horizontal",
      contents,
      spacing: "sm",
    })),
  };
}

/** 產生每日一抽報表 */
export function generateDailyGachaInfo({
  newCharacters,
  collectedCount,
  allCount,
  gainGodStoneAmount,
  ownGodStone,
  costGodStone,
}: DailyGachaInfo): FlexBubble {
  const collectRate = Math.round((collectedCount / Number(allCount)) * 10000) / 100;
  const cost = costGodStone === 0 ? "" : `- ${String(costGodStone)}`;
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "image",
          url: "https://i.imgur.com/GCjkKhZ.jpg",
          size: "full",
          gravity: "top",
          aspectMode: "cover",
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
                  text: "每日一抽",
                  size: "xl",
                  color: PALETTE.white,
                  weight: "bold",
                },
              ],
            },
            {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "text",
                  color: OVERLAY.onColor,
                  size: "sm",
                  contents: [
                    {
                      type: "span",
                      text: "新角色：",
                    },
                    ...newCharacters.map(({ name }) => ({ type: "span", text: `${name} ` })),
                  ],
                  wrap: true,
                },
                {
                  type: "text",
                  color: OVERLAY.onColor,
                  size: "sm",
                  contents: [
                    {
                      type: "span",
                      text: `獲得女神石：${String(ownGodStone)} + ${String(gainGodStoneAmount)} ${cost}`,
                    },
                  ],
                },
              ],
              spacing: "lg",
            },
            {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "box",
                  layout: "horizontal",
                  contents: [
                    {
                      type: "text",
                      text: "距離滿收藏",
                      color: OVERLAY.onColor,
                      size: "xs",
                    },
                    {
                      type: "text",
                      text: `${String(collectedCount)}/${String(allCount)}`,
                      color: OVERLAY.onColor,
                      size: "xs",
                      align: "end",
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
                      contents: [],
                      height: "6px",
                      width: `${String(collectRate)}%`,
                      backgroundColor: SEMANTIC.secondary.light,
                    },
                  ],
                  backgroundColor: OVERLAY.onColorSoft,
                  height: "6px",
                },
              ],
              margin: "xs",
            },
          ],
          position: "absolute",
          offsetBottom: "0px",
          offsetStart: "0px",
          offsetEnd: "0px",
          backgroundColor: OVERLAY.scrimCyan,
          paddingAll: "20px",
          paddingTop: "18px",
        },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: "NEW",
              color: PALETTE.white,
              align: "center",
              size: "xs",
              offsetTop: "3px",
            },
          ],
          position: "absolute",
          cornerRadius: "20px",
          offsetTop: "18px",
          backgroundColor: SEMANTIC.danger.main,
          offsetStart: "12px",
          height: "25px",
          width: "70px",
        },
      ],
      paddingAll: "0px",
    },
  };
}

// 稀有度上色：彩 / 金 / 銀 各取 theme.ts 的 RARITY，文字同時保留名稱，不單靠顏色辨識
const RARE_STYLE: Readonly<Record<string, { name: string; color: string }>> = {
  3: { name: "彩", color: RARITY.epic.main },
  2: { name: "金", color: RARITY.legendary.text },
  1: { name: "銀", color: RARITY.common.text },
};

/** 每種稀有度一段「名稱×數量」，稀有的在前 */
function rareParts(rareCount: RareCount): { text: string; color: string }[] {
  return Object.entries(rareCount)
    .sort(([a], [b]) => Number(b) - Number(a))
    .flatMap(([star, count]) => {
      const style = RARE_STYLE[star];
      return style ? [{ text: `${style.name}×${String(count)}`, color: style.color }] : [];
    });
}

/** 轉蛋結果摘要文字（給 altText 用），例如「彩×1 金×2 銀×7」 */
export function formatRareSummary(rareCount: RareCount): string {
  return rareParts(rareCount)
    .map(part => part.text)
    .join(" ");
}

export function generateGachaResult({
  rewards,
  tag,
  rareCount,
  hasCooldown,
}: GachaResult): FlexBubble {
  const reportSpans = rareParts(rareCount).flatMap(({ text, color }, index): FlexNode[] => {
    const span = { type: "span", text, color, weight: "bold" };
    return index === 0 ? [span] : [{ type: "span", text: " " }, span];
  });

  const report: FlexNode[] = [
    {
      type: "text",
      contents: [
        { type: "span", text: "許願內容：" },
        { type: "span", text: tag === undefined || tag === "" ? "-" : tag },
      ],
      weight: "bold",
      align: "center",
    },
    {
      type: "text",
      contents: reportSpans.length > 0 ? reportSpans : [{ type: "span", text: "-" }],
      align: "center",
    },
  ];
  if (hasCooldown) {
    report.push({
      type: "text",
      text: "群組聊天室，每位成員限定120秒CD",
      size: "xs",
      color: SURFACE.textMuted,
      align: "center",
    });
  }

  return {
    type: "bubble",
    body: genGachaContent(rewards),
    footer: { type: "box", layout: "vertical", contents: report, spacing: "md" },
  };
}
