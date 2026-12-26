import {
  card,
  column,
  heading,
  keyValue,
  note,
  progressBar,
  row,
  statCell,
  withStone,
} from "../../../util/flexKit";
import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { CHERRY, REWARD, SUCCESS } from "../../common/theme";

interface Wallet {
  godStone: number | string;
  paidStone: number | string;
}

interface JankenRecord {
  win: number | string;
  lose: number | string;
  draw: number | string;
  /** 勝率 %; null before the first decisive match. */
  rate: number | null;
}

export interface ProgressCard extends Wallet {
  characterCurrent: number;
  /** A string when it comes from the Redis cache. */
  characterTotal: number | string;
  /** 0–100 */
  starProgress: number;
  /** Days since the last one; null when there is none. */
  lastRainbowDays?: number | string | null;
  lastHasNewDays?: number | string | null;
  janken: JankenRecord;
}

function collection(name: string, value: string, percent: number, detail: string): FlexNode {
  return column([keyValue(name, value), progressBar(percent), note(detail, { align: "end" })], {
    spacing: "xs",
  });
}

function daysAgo(days: number | string | null | undefined): string {
  return days === null || days === undefined ? "-" : `${String(days)} 天前`;
}

function stones(value: number | string): string {
  return Number(value).toLocaleString("en-US");
}

export function build({
  characterCurrent,
  characterTotal,
  starProgress,
  godStone,
  paidStone,
  lastRainbowDays,
  lastHasNewDays,
  janken: { win, lose, draw, rate },
}: ProgressCard): FlexBubble {
  const total = Number(characterTotal);
  const collected = total > 0 ? Math.round((characterCurrent / total) * 100) : 0;

  return card({
    title: "收藏與戰績",
    body: [
      row(
        [
          statCell(
            stones(godStone),
            withStone(note("女神石", { flex: 0 }), { justifyContent: "center" }),
            REWARD.ink
          ),
          statCell(stones(paidStone), "付費贊助", REWARD.ink),
        ],
        { spacing: "sm" }
      ),
      collection(
        "蒐集角色",
        `${String(characterCurrent)} / ${String(characterTotal)}`,
        collected,
        `上次出彩 ${daysAgo(lastRainbowDays)}`
      ),
      collection(
        "累積星數",
        `${String(starProgress)}%`,
        starProgress,
        `上次出新 ${daysAgo(lastHasNewDays)}`
      ),
      row([
        heading("猜拳戰績", { flex: 1 }),
        note(`勝率 ${rate === null ? "-" : `${String(rate)}%`}`, {
          flex: 0,
          wrap: false,
          gravity: "center",
        }),
      ]),
      row(
        [
          statCell(String(win), "勝", SUCCESS.main),
          statCell(String(lose), "敗", CHERRY.main),
          statCell(String(draw), "平"),
        ],
        { spacing: "sm" }
      ),
    ],
  });
}
