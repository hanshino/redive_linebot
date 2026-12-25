import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import * as i18n from "../../../util/i18n";
import { buildAccentBar, buildSubPanel, COLORS, type SubscriptionPanel } from "./_shared";

function countText(panels: readonly SubscriptionPanel[]): string {
  const paused = panels.filter(p => (p.paused ?? null) !== null).length;
  return paused > 0
    ? i18n.__("message.subscribe.card_count_with_paused", { total: panels.length, paused })
    : `${String(panels.length)} 張啟用中`;
}

function header(panels: readonly SubscriptionPanel[]): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: "訂閱特權",
        weight: "bold",
        size: "sm",
        color: COLORS.text,
        flex: 1,
      },
      {
        type: "text",
        text: countText(panels),
        size: "xs",
        color: COLORS.textMuted,
        align: "end",
        gravity: "bottom",
        flex: 0,
      },
    ],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    paddingBottom: "sm",
    alignItems: "center",
  };
}

export function build({ panels }: { panels: readonly SubscriptionPanel[] }): FlexBubble {
  const contents = [
    buildAccentBar({ startColor: COLORS.amber500, endColor: COLORS.amber300 }),
    header(panels),
    ...panels.map(buildSubPanel),
  ];

  return {
    type: "bubble",
    size: "mega",
    body: {
      type: "box",
      layout: "vertical",
      contents,
      spacing: "none",
      paddingAll: "none",
    },
  };
}
