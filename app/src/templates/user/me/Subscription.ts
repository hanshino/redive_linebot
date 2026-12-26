import { card } from "../../../util/flexKit";
import type { FlexBubble } from "../../../util/flexNode";
import * as i18n from "../../../util/i18n";
import { buildSubPanel, type SubscriptionPanel } from "./_shared";

function countText(panels: readonly SubscriptionPanel[]): string {
  const paused = panels.filter(p => (p.paused ?? null) !== null).length;
  return paused > 0
    ? i18n.__("message.subscribe.card_count_with_paused", { total: panels.length, paused })
    : `${String(panels.length)} 張啟用中`;
}

export function build({ panels }: { panels: readonly SubscriptionPanel[] }): FlexBubble {
  return card({ title: "訂閱特權", aside: countText(panels), body: panels.map(buildSubPanel) });
}
