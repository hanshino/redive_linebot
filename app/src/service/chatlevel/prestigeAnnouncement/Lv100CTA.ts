// LINE Flex carousel for the "you've hit Lv.100, time to prestige" broadcast.

import {
  card,
  heading,
  hint,
  iconImage,
  keyValue,
  note,
  progressBar,
  steps,
} from "../../../util/flexKit";
import { BLESSING_ICONS } from "../../../util/flexIcon";
import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import {
  type AnnouncedPlayer,
  type FlexAnnouncement,
  PRESTIGE_CAP,
  featureRow,
  milestoneCard,
  playerName,
} from "./_shared";

export interface Lv100CTAInput extends AnnouncedPlayer {
  /** 0..PRESTIGE_CAP-1 */
  prestigeCount: number;
  /** display_name of the unconsumed passed trial */
  passedTrialName?: string | null | undefined;
  liffUri: string;
}

const BLESSINGS = [
  { icon: BLESSING_ICONS.language_gift, name: "語言天賦", desc: "每則訊息 +8% XP" },
  { icon: BLESSING_ICONS.swift_tongue, name: "迅雷語速", desc: "冷卻速度提升" },
  { icon: BLESSING_ICONS.ember_afterglow, name: "燃燒餘熱", desc: "中段 tier ↑" },
  { icon: BLESSING_ICONS.whispering, name: "絮語之心", desc: "群組門檻降低" },
  { icon: BLESSING_ICONS.rhythm_spring, name: "節律之泉", desc: "連續發話加成" },
  { icon: BLESSING_ICONS.star_guard, name: "群星加護", desc: "群組加成 slope ↑" },
  { icon: BLESSING_ICONS.greenhouse, name: "溫室之語", desc: "小群組 +30%" },
];

function occasionHint(prestigeCount: number): FlexNode[] {
  if (prestigeCount === PRESTIGE_CAP - 1) {
    return [hint("此為最終轉生 — 完成後達成覺醒", "sparkles")];
  }
  return prestigeCount === 0 ? [hint("蜜月加成將在首次轉生後消失", "heart")] : [];
}

function blessingsBubble(prestigeCount: number): FlexBubble {
  const remaining = Math.max(PRESTIGE_CAP - 1 - prestigeCount, 0);
  const footnote =
    remaining > 0
      ? `自由挑選 · 永久效果 · 後續轉生陸續解鎖剩餘 ${String(remaining)} 個`
      : "自由挑選 · 永久效果 · 此為最後一個祝福";
  return card({
    title: "七大祝福",
    aside: "擇一永久強化",
    body: [
      ...BLESSINGS.map(({ icon, name, desc }) => featureRow(iconImage(icon, "18px"), name, desc)),
      note(footnote),
    ],
  });
}

/** Build the Lv.100 prestige CTA flex carousel. */
export function build({
  displayName,
  pictureUrl,
  prestigeCount,
  passedTrialName,
  liffUri,
}: Lv100CTAInput): FlexAnnouncement {
  const safeName = playerName(displayName);
  const safeCount = Number.isInteger(prestigeCount) ? prestigeCount : 0;
  const hasTrialName =
    passedTrialName !== undefined && passedTrialName !== null && passedTrialName !== "";
  return {
    altText: `${safeName} 已達 Lv.100，可前往 LIFF 完成轉生`,
    contents: {
      type: "carousel",
      contents: [
        milestoneCard({
          displayName: safeName,
          pictureUrl,
          level: 100,
          icon: "zap",
          headline: "轉生時刻來臨",
          subtitle: hasTrialName
            ? `${passedTrialName} 試煉的成果即將收割`
            : "準備好邁向下一個階段了嗎？",
          body: [
            heading("轉生後會發生什麼？"),
            steps([
              "等級歸零，但 7 選 1 的祝福永久保留",
              "已通過試煉的成果（永久加成）保留下來",
              `累計 ${String(PRESTIGE_CAP)} 次轉生 → 覺醒終態（封頂）`,
            ]),
            keyValue("轉生進度", `${String(safeCount)} / ${String(PRESTIGE_CAP)}`),
            progressBar((safeCount / PRESTIGE_CAP) * 100),
            ...occasionHint(safeCount),
          ],
          button: { text: "前往選擇祝福", uri: liffUri },
        }),
        blessingsBubble(safeCount),
      ],
    },
  };
}
