import { chunk } from "lodash";
import { flexAsset } from "../../util/flexAsset";
import {
  card,
  chip,
  column,
  keyValue,
  label,
  note,
  panel,
  progressBar,
  row,
  withStone,
} from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../common";
import { ACTION, CHERRY, PAPER, RARITY, REWARD } from "../common/theme";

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

const formatCount = (count: number): string => count.toLocaleString("en-US");

/** 產生每日一抽報表 */
export function generateDailyGachaInfo({
  newCharacters,
  collectedCount,
  allCount,
  gainGodStoneAmount,
  ownGodStone,
  costGodStone,
}: DailyGachaInfo): FlexBubble {
  const newNames = newCharacters.map(({ name }) => name).join("、");
  const stoneRows = [
    keyValue("重複獎勵", `+${formatCount(gainGodStoneAmount)}`, { color: REWARD.ink }),
    ...(costGodStone === 0
      ? []
      : [keyValue("消耗", `-${formatCount(costGodStone)}`, { color: CHERRY.main })]),
    row(
      [
        note("女神石", { flex: 0, wrap: false, gravity: "center" }),
        withStone(
          label(formatCount(ownGodStone + gainGodStoneAmount - costGodStone), {
            weight: "bold",
            flex: 0,
          }),
          { flex: 1, justifyContent: "flex-end" }
        ),
      ],
      { spacing: "md" }
    ),
  ];
  return card({
    title: "每日一抽",
    hero: { type: "image", url: flexAsset("dailyGacha.jpg"), size: "full", aspectRatio: "3:1" },
    body: [
      ...(newNames === ""
        ? []
        : [
            panel([
              row(
                [
                  chip("NEW", CHERRY.main, ACTION.text),
                  note(newNames, { color: PAPER.text, weight: "bold", flex: 1 }),
                ],
                { spacing: "md" }
              ),
            ]),
          ]),
      panel(stoneRows),
      column(
        [
          keyValue("圖鑑收集", `${String(collectedCount)} / ${String(allCount)}`),
          progressBar((collectedCount / Number(allCount)) * 100),
        ],
        { spacing: "sm" }
      ),
    ],
  });
}

// 文字保留稀有度名稱，不單靠顏色辨識
const RARE_STYLE: Readonly<Record<string, { name: string; color: string }>> = {
  3: { name: "彩", color: RARITY.legendary },
  2: { name: "金", color: RARITY.epic },
  1: { name: "銀", color: RARITY.common },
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
  const images = rewards.map(({ imageUrl }): FlexNode => ({
    type: "image",
    url: imageUrl,
    size: "full",
    flex: 1,
  }));
  const rows = chunk(images, IMAGES_PER_ROW).map(contents => row(contents, { spacing: "sm" }));
  const rares = rareParts(rareCount).map(({ text, color }) => chip(text, color, ACTION.text));
  return card({
    title: "轉蛋結果",
    aside: tag === undefined || tag === "" ? "" : `許願：${tag}`,
    body: [
      panel(rows),
      ...(rares.length > 0 ? [row(rares, { spacing: "sm", justifyContent: "center" })] : []),
      ...(hasCooldown ? [note("群組內每人 120 秒可抽一次", { align: "center" })] : []),
    ],
  });
}
