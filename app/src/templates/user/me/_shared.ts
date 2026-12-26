import { chip, note, panel, rich, row, span, withIcon } from "../../../util/flexKit";
import type { FlexNode } from "../../../util/flexNode";
import * as i18n from "../../../util/i18n";
import { AWNING, PAPER, REWARD } from "../../common/theme";

/** Why a subscription card gives nothing now: what happens to it once Plus ends. */
export type PausedReason = "resume" | "expire";

export interface EffectLine {
  text: string;
  /** Only Plus grants it. */
  exclusive: boolean;
}

/** One subscription card of the user. */
export interface SubscriptionPanel {
  /** The subscribe_card key: month, month_plus, season. */
  key: string;
  titleText: string;
  /** YYYY-MM-DD */
  expireText: string;
  effects?: readonly EffectLine[];
  paused?: PausedReason | null;
}

interface PanelStyle {
  tagBg: string;
  tagFg: string;
  bg: string;
  border: string;
}

/**
 * Three looks: normal (month / season), Plus (the upper tier) and paused (overridden by Plus).
 * Flex has no opacity, so "paused" is muted colours only.
 */
export const PANEL_STYLES = {
  month: { tagBg: AWNING.bg, tagFg: AWNING.text, bg: PAPER.card, border: PAPER.frame },
  season: { tagBg: REWARD.main, tagFg: REWARD.onMain, bg: PAPER.card, border: PAPER.frame },
  plus: { tagBg: PAPER.frame, tagFg: REWARD.main, bg: REWARD.bg, border: PAPER.frame },
  paused: { tagBg: PAPER.line, tagFg: PAPER.textMuted, bg: PAPER.inset, border: PAPER.line },
} satisfies Record<string, PanelStyle>;

function panelStyle(key: string, pausedBy: PausedReason | null): PanelStyle {
  if (pausedBy !== null) return PANEL_STYLES.paused;
  if (key === "month_plus") return PANEL_STYLES.plus;
  return key === "season" ? PANEL_STYLES.season : PANEL_STYLES.month;
}

const PAUSED_TEXT_KEY: Readonly<Record<PausedReason, string>> = {
  resume: "message.subscribe.paused_by_plus_resume",
  expire: "message.subscribe.paused_by_plus_expire",
};

function buildEffectLine({ text, exclusive }: EffectLine): FlexNode {
  const spans = [span(text, { color: PAPER.text })];
  if (exclusive) {
    spans.push(
      span(`  ${i18n.__("message.subscribe.effect_exclusive_plus")}`, {
        color: REWARD.ink,
        weight: "bold",
      })
    );
  }
  return rich(spans);
}

export function buildSubPanel({
  key,
  titleText,
  expireText,
  effects = [],
  paused = null,
}: SubscriptionPanel): FlexNode {
  const { tagBg, tagFg, bg, border } = panelStyle(key, paused);
  const lines =
    paused === null
      ? effects.map(buildEffectLine)
      : [withIcon("pause", note(i18n.__(PAUSED_TEXT_KEY[paused])))];
  return panel(
    [
      row(
        [
          chip(titleText, tagBg, tagFg),
          note(`${expireText} 到期`, { align: "end", gravity: "center", flex: 1 }),
        ],
        { spacing: "sm", alignItems: "center" }
      ),
      ...lines,
    ],
    { backgroundColor: bg, borderColor: border }
  );
}
