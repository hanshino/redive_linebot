// LINE Flex bubble announcing that a player has just entered a prestige trial.

import { card, heading, keyValue, note } from "../../../util/flexKit";
import { STAGE } from "../../../util/flexTheme";
import { type FlexAnnouncement, playerName } from "./_shared";

export interface TrialEnterInput {
  displayName?: string | null | undefined;
  /** departure | hardship | rhythm | solitude | awakening; any other reads as departure. */
  slug: string;
  /** 1–5 */
  star: number;
  /** Chinese display name (e.g. 啟程). */
  trialName: string;
  /** YYYY-MM-DD */
  deadline: string;
}

interface TrialCopy {
  slogan: string;
  restriction: string;
  reward: string;
}

const DEPARTURE: TrialCopy = {
  slogan: "第一步，從這裡踏出。",
  restriction: "無限制 · 暖身",
  reward: "過關 → 基礎強化",
};

const TRIALS: Readonly<Record<string, TrialCopy>> = {
  departure: DEPARTURE,
  hardship: {
    slogan: "鈍刃磨亮，需以時日。",
    restriction: "期間 XP ×0.7",
    reward: "過關 → 永久 +10% XP",
  },
  rhythm: {
    slogan: "順流者勝，逆潮者亡。",
    restriction: "冷卻 ×1.33",
    reward: "過關 → 中段 tier 上升",
  },
  solitude: {
    slogan: "獨身入谷，只聞己聲。",
    restriction: "群組加成失效",
    reward: "過關 → 群組加成翻倍",
  },
  awakening: {
    slogan: "焚身為炬，方見天明。",
    restriction: "期間 XP ×0.5",
    reward: "永久 +15% XP · 覺醒態",
  },
};

/** Build the trial-enter flex bubble. */
export function build({
  displayName,
  slug,
  star,
  trialName,
  deadline,
}: TrialEnterInput): FlexAnnouncement {
  const { slogan, restriction, reward } = TRIALS[slug] ?? DEPARTURE;
  const safeName = playerName(displayName);
  const wrapped = { wrap: true, size: "xs" };
  return {
    altText: `${safeName} 踏入了 ★${String(star)} ${trialName} 試煉`,
    contents: card({
      ground: "stage",
      size: "deca",
      title: `★${String(star)} ${trialName}`,
      aside: slug === "awakening" ? "最終試煉" : "試煉開始",
      body: [
        heading(`${safeName} 踏入了試煉`, "stage", { wrap: true }),
        note(slogan, "stage", { margin: "xs" }),
        keyValue("限制", restriction, "stage", wrapped),
        keyValue("獎勵", reward, "stage", { ...wrapped, color: STAGE.accent }),
        keyValue("期限", `60 天 · 至 ${deadline}`, "stage", wrapped),
      ],
    }),
  };
}
