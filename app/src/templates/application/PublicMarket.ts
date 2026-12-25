import { getLiffUri, type FlexBubble } from "../common";
import { OVERLAY, PALETTE, SEMANTIC, SURFACE, TINT } from "../common/theme";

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

/**
 * 公開市場總覽 bubble（`.市場`）。
 * 版型來自設計稿 line-flex-market.json，數字改為由 service 帶入。
 */
export function generateMarketBubble({
  myOpenCount,
  maxOpen,
  totalOpenCount,
  feePercent,
}: MarketSummary): FlexBubble {
  // 配額條寬度：0 也給 0%，滿了就 100%，避免超出容器。
  const quotaRatio = maxOpen > 0 ? Math.min(myOpenCount / maxOpen, 1) : 0;
  const quotaWidth = `${String(Math.round(quotaRatio * 100))}%`;

  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      paddingAll: "20px",
      paddingBottom: "16px",
      background: {
        type: "linearGradient",
        angle: "135deg",
        startColor: PALETTE.cyan700,
        endColor: PALETTE.cyan600,
      },
      contents: [
        {
          type: "box",
          layout: "baseline",
          contents: [
            {
              type: "text",
              text: "公開市場",
              size: "xl",
              weight: "bold",
              color: PALETTE.white,
              flex: 0,
            },
            {
              type: "text",
              text: `手續費 ${String(feePercent)}%`,
              size: "xs",
              color: PALETTE.white,
              align: "end",
              gravity: "center",
            },
          ],
        },
        {
          type: "text",
          text: "賣單最低價 · 收購單最高價",
          size: "xs",
          color: OVERLAY.onColorMuted,
          margin: "sm",
        },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "20px",
      spacing: "md",
      contents: [
        {
          type: "box",
          layout: "baseline",
          contents: [
            {
              type: "text",
              text: "我的開放委託",
              size: "sm",
              color: SURFACE.textMuted,
              flex: 0,
            },
            {
              type: "text",
              text: `${String(myOpenCount)} / ${String(maxOpen)}`,
              size: "md",
              weight: "bold",
              color: SURFACE.text,
              align: "end",
            },
          ],
        },
        {
          type: "box",
          layout: "vertical",
          height: "6px",
          backgroundColor: TINT.cyan.bg,
          cornerRadius: "3px",
          contents: [
            {
              type: "box",
              layout: "vertical",
              width: quotaWidth,
              height: "6px",
              backgroundColor: PALETTE.cyan600,
              cornerRadius: "3px",
              contents: [{ type: "filler" }],
            },
          ],
        },
        {
          type: "text",
          text: "賣單 + 收購單合計",
          size: "xs",
          color: SURFACE.textMuted,
          margin: "sm",
        },
        {
          type: "separator",
          margin: "lg",
          color: SURFACE.dividerMuted,
        },
        {
          type: "box",
          layout: "baseline",
          margin: "lg",
          contents: [
            {
              type: "text",
              text: "全站開放委託",
              size: "sm",
              color: SURFACE.textMuted,
              flex: 0,
            },
            {
              type: "text",
              text: `${String(totalOpenCount)} 筆`,
              size: "sm",
              weight: "bold",
              color: SURFACE.text,
              align: "end",
            },
          ],
        },
        {
          type: "box",
          layout: "baseline",
          margin: "sm",
          contents: [
            {
              type: "text",
              text: "手續費",
              size: "sm",
              color: SURFACE.textMuted,
              flex: 0,
            },
            {
              type: "text",
              text: `成交價 ${String(feePercent)}%（向上取整，銷毀）`,
              size: "xs",
              color: SURFACE.textMuted,
              align: "end",
              wrap: true,
            },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          margin: "lg",
          spacing: "sm",
          paddingAll: "12px",
          backgroundColor: TINT.gold.bg,
          cornerRadius: "8px",
          borderWidth: "1px",
          borderColor: TINT.gold.border,
          contents: [
            {
              type: "text",
              text: "⚠",
              size: "sm",
              color: TINT.gold.ink,
              flex: 0,
            },
            {
              type: "text",
              text: "賣出時你的升星強化不會轉移，買家收到的是角色初始星數。",
              size: "xs",
              color: TINT.gold.ink,
              wrap: true,
            },
          ],
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "16px",
      paddingTop: "none",
      spacing: "sm",
      contents: [
        {
          type: "button",
          style: "primary",
          height: "sm",
          color: SEMANTIC.primary.main,
          action: {
            type: "uri",
            label: "前往市場",
            uri: getLiffUri("full", "/trade/market"),
          },
        },
        {
          type: "button",
          style: "link",
          height: "sm",
          action: {
            type: "uri",
            label: "我要掛賣單",
            uri: getLiffUri("full", "/trade/market?post=sell"),
          },
        },
        {
          type: "button",
          style: "link",
          height: "sm",
          action: {
            type: "uri",
            label: "我要發收購單",
            uri: getLiffUri("full", "/trade/market?post=buy"),
          },
        },
      ],
    },
    styles: {
      footer: {
        separator: false,
      },
    },
  };
}
