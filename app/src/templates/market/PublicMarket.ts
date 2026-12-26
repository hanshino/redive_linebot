import { flexAsset } from "../../util/flexAsset";
import {
  card,
  column,
  hint,
  keyValue,
  openUri,
  primaryButton,
  progressBar,
  row,
  secondaryButton,
} from "../../util/flexKit";
import { getLiffUri, type FlexBubble } from "../common";

export interface MarketSummary {
  /** 我的開放掛單數（賣單 + 收購單合計） */
  myOpenCount: number;
  /** 掛單上限（兩種方向共用） */
  maxOpen: number;
  /** 全站開放掛單數 */
  totalOpenCount: number;
  /** 手續費百分比 */
  feePercent: number;
}

/** 公開市場總覽 bubble（`.市場`）。 */
export function generateMarketBubble({
  myOpenCount,
  maxOpen,
  totalOpenCount,
  feePercent,
}: MarketSummary): FlexBubble {
  const quota = maxOpen > 0 ? Math.round((myOpenCount / maxOpen) * 100) : 0;
  const market = getLiffUri("full", "/trade/market");

  return card({
    title: "公開市場",
    hero: { type: "image", url: flexAsset("hubTrading.jpg"), size: "full", aspectRatio: "3:1" },
    body: [
      keyValue("全站開放委託", `${String(totalOpenCount)} 筆`),
      column(
        [
          keyValue("我的委託（賣單＋收購單）", `${String(myOpenCount)} / ${String(maxOpen)}`),
          progressBar(quota),
        ],
        { spacing: "sm" }
      ),
      keyValue("手續費", `成交價 ${String(feePercent)}%（向上取整，銷毀）`),
      hint("賣出時升星強化不會轉移，買家收到的是角色初始星數。"),
    ],
    actions: [
      primaryButton("前往市場", openUri("前往市場", market)),
      row(
        [
          secondaryButton("掛賣單", openUri("掛賣單", `${market}?post=sell`)),
          secondaryButton("發收購單", openUri("發收購單", `${market}?post=buy`)),
        ],
        { spacing: "sm" }
      ),
    ],
  });
}
