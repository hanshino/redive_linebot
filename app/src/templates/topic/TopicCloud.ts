// LINE Flex for the chat word-cloud feature: the in-chat 排行條 view.
//
// LINE can't lay out a real cloud without rendering an image, so in-chat we use
// a ranked bar list (rank + keyword + proportional bar + real count). The real
// cloud lives in the LIFF page; the footer button is a one-tap entry there.

import {
  card,
  column,
  heading,
  label,
  note,
  openUri,
  primaryButton,
  progressBar,
  row,
} from "../../util/flexKit";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { AWNING, PAPER, REWARD } from "../common/theme";

export interface KeywordRow {
  keyword: string;
  count: number;
}

export interface WordCloud {
  /** Most used first. */
  rows: readonly KeywordRow[];
  /** 期間說明（如「近 30 天」） */
  period: string;
  /** 標題（如「📊 我的文字雲」） */
  title: string;
  /** 副標（如「共 1,234 次發言用字」） */
  subtitle?: string;
  /** footer 按鈕連結；省略則用 getLiffUri(full, /topics) */
  liffUri?: string;
}

// Bar-width mapping. Counts are very skewed (one or two giant terms, long tail
// of small ones), so a linear bar would crush the tail into invisibility. Floor
// every bar at FLOOR% and gamma-compress so small counts stay readable while the
// max still reaches 100%. The printed count stays the verbatim source of truth.
const FLOOR = 8;
const GAMMA = 0.7;

function fillPct(count: number, maxCount: number): number {
  if (Number.isNaN(maxCount) || maxCount <= 0) return FLOOR;
  const ratio = Math.max(0, Math.min(1, count / maxCount));
  return Math.round(FLOOR + (100 - FLOOR) * Math.pow(ratio, GAMMA));
}

const PODIUM = 3;

function keywordRow({ keyword, count }: KeywordRow, rankIndex: number, maxCount: number): FlexNode {
  const onPodium = rankIndex < PODIUM;
  return column(
    [
      row(
        [
          heading(String(rankIndex + 1), "paper", {
            flex: 0,
            color: onPodium ? REWARD.ink : PAPER.textMuted,
          }),
          label(keyword, "paper", { weight: "bold", flex: 1 }),
          note(String(count), "paper", { flex: 0, wrap: false, gravity: "center" }),
        ],
        { spacing: "sm" }
      ),
      progressBar(fillPct(count, maxCount), "paper", onPodium ? REWARD.main : AWNING.bg),
    ],
    { spacing: "xs" }
  );
}

/**
 * 排行條 Flex（giga bubble）。空 rows 回傳一顆「尚無資料」bubble，
 * 呼叫端也可自行改回純文字。
 */
export function generateWordCloudFlex({
  rows,
  period,
  title,
  subtitle,
  liffUri,
}: WordCloud): FlexBubble {
  const [top] = rows;
  if (!top) return generateNoDataFlex({ title, period });

  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return card({
    size: "giga",
    title,
    aside: period,
    body: [
      note(subtitle ?? `前 ${String(rows.length)} 名，累計 ${String(total)} 次`),
      ...rows.map((item, index) => keywordRow(item, index, top.count)),
    ],
    actions: [
      primaryButton(
        "看完整文字雲",
        openUri("看完整文字雲", liffUri ?? getLiffUri("full", "/topics"))
      ),
    ],
  });
}

/** 尚無資料時的提示 bubble。 */
export function generateNoDataFlex({
  title = "文字雲",
  period = "近 30 天",
}: { title?: string; period?: string } = {}): FlexBubble {
  return card({
    size: "kilo",
    title,
    body: [note(`${period}還沒有足夠的發言用字，多聊聊天再來看看吧！`)],
  });
}

export const generateNoDataText = (): string => "目前還沒有足夠的發言用字，多聊聊天再來看看吧！";

export const _internal = { fillPct, FLOOR };
