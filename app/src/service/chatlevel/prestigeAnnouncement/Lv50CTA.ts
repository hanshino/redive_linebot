import { card, heading, hint, note } from "../../../util/flexKit";
import type { FlexBubble } from "../../../util/flexNode";
import { REWARD } from "../../../util/flexTheme";
import {
  type AnnouncedPlayer,
  type FlexAnnouncement,
  featureRow,
  milestoneCard,
  playerName,
} from "./_shared";

export interface Lv50CTAInput extends AnnouncedPlayer {
  /** Current level (display only, normally 50). */
  level: number;
  /** Drives the honeymoon hint. */
  prestigeCount: number;
  /** Prestige page LIFF URL. */
  liffUri: string;
}

const TRIALS = [
  { star: 1, name: "啟程", desc: "暖身，無限制" },
  { star: 2, name: "刻苦", desc: "XP ×0.7，永久 +10%" },
  { star: 3, name: "律動", desc: "冷卻 ×1.33，中段 tier ↑" },
  { star: 4, name: "孤鳴", desc: "群組加成失效，通過後翻倍" },
  { star: 5, name: "覺悟", desc: "XP ×0.5，+15% + 覺醒" },
];

function trialsBubble(showHoneymoon: boolean): FlexBubble {
  return card({
    title: "五項試煉",
    aside: "通過後永久強化",
    body: [
      ...TRIALS.map(({ star, name, desc }) =>
        featureRow(heading(`★${String(star)}`, { flex: 0, color: REWARD.ink }), name, desc)
      ),
      note("自由選順序 · 60 天為期 · 期間 XP 同時計入等級與試煉進度"),
      ...(showHoneymoon ? [hint("蜜月加成中 · XP +20%", "heart")] : []),
    ],
  });
}

/** Build the Lv.50 CTA flex carousel for a freshly-promoted player. */
export function build({
  displayName,
  pictureUrl,
  level,
  prestigeCount,
  liffUri,
}: Lv50CTAInput): FlexAnnouncement {
  const safeName = playerName(displayName);
  return {
    altText: `${safeName} 已達成 Lv.${String(level)}，可前往 LIFF 開始挑戰試煉`,
    contents: {
      type: "carousel",
      contents: [
        milestoneCard({
          displayName: safeName,
          pictureUrl,
          level,
          icon: "sparkles",
          headline: "轉生系統解放",
          subtitle: "你的試煉之路已開啟",
          body: [
            note("Lv.100 達標後可挑戰試煉並選擇祝福，完成後等級歸零、獲得永久強化。", {
              size: "sm",
            }),
            note("累計 5 次轉生 → 覺醒者（最終態，封頂）。", { size: "sm" }),
          ],
          button: { text: "前往挑戰試煉", uri: liffUri },
        }),
        trialsBubble(prestigeCount === 0),
      ],
    },
  };
}
