import {
  card,
  column,
  divider,
  heading,
  iconChip,
  keyValue,
  label,
  note,
  openUri,
  panel,
  playerAwning,
  progressBar,
  rich,
  row,
  span,
  statCell,
} from "../../../util/flexKit";
import type { IconName } from "../../../util/flexIcon";
import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { humanNumber } from "../../../util/humanNumber";
import { CHERRY, PAPER, REWARD, SUCCESS } from "../../common/theme";
import { buildSubPanel, type SubscriptionPanel } from "./_shared";

/** Today's raw XP against the tier limits; without the limits the bar is left out. */
interface DailyCap {
  dailyRaw?: number | undefined;
  tier1Upper?: number | undefined;
  tier2Upper?: number | undefined;
}

export interface PrestigeFlag {
  icon?: IconName;
  text: string;
}

interface Hero extends DailyCap {
  displayName: string;
  pictureUrl: string;
  level: number;
  /** % to the next level, 0–100 */
  expRate: number;
  expCurrent: number;
  /** 0 at the level cap */
  expNext: number;
  /** Prestige status flags ("覺醒者", "★N 試煉中", …), shown behind the icon of the first. */
  flags?: readonly PrestigeFlag[];
}

interface TodayQuests {
  gacha: boolean;
  janken: boolean;
  weeklyCompleted: number;
}

interface SigninCounts {
  streak: number;
  monthCount: number;
  daysInMonth: number;
  total: number;
}

interface SubscriptionBadge {
  text: string;
}

export interface ProfileCard extends Hero {
  today: TodayQuests;
  signin?: SigninCounts;
  /** 簽到月曆 LIFF 連結 */
  signinUri: string;
  xpHistoryUri: string;
  /** The user's only subscription card, shown inline. */
  subscriptionPanel: SubscriptionPanel | null;
  /** Shown instead of the panel when the cards have their own bubble. */
  subscriptionBadge: SubscriptionBadge | null;
}

const NO_SIGNIN: SigninCounts = { streak: 0, monthCount: 0, daysInMonth: 0, total: 0 };
const WEEKLY_QUESTS = 7;

function meter(name: string, value: string, percent: number, color?: string): FlexNode {
  return column([keyValue(name, value, { size: "xs" }), progressBar(percent, color)], {
    spacing: "xs",
  });
}

function dailyCap({ dailyRaw = 0, tier1Upper = 0, tier2Upper = 0 }: DailyCap): FlexNode[] {
  if (tier1Upper === 0 || tier2Upper <= tier1Upper) return [];

  const raw = Math.max(0, Math.floor(dailyRaw));
  let value = `${String(raw)} · 3% 微量`;
  let color = CHERRY.main;
  if (raw < tier1Upper) {
    value = `${String(raw)} / ${String(tier1Upper)} · 滿速`;
    color = SUCCESS.main;
  } else if (raw < tier2Upper) {
    value = `${String(raw)} / ${String(tier2Upper)} · 30%`;
    color = REWARD.main;
  }
  return [meter("今日經驗區段", value, Math.round((raw / tier2Upper) * 100), color)];
}

function questRow({ gacha, janken, weeklyCompleted }: TodayQuests): FlexNode {
  const daily = (done: boolean, name: string): FlexNode =>
    statCell(done ? "✓" : "未完成", name, done ? SUCCESS.main : CHERRY.main);
  const weekly = String(Math.min(weeklyCompleted, WEEKLY_QUESTS));
  return row(
    [
      daily(gacha, "今日轉蛋"),
      daily(janken, "今日猜拳"),
      statCell(`${weekly}/${String(WEEKLY_QUESTS)}`, "週任務"),
    ],
    { spacing: "sm" }
  );
}

function linkRow(text: string, actionLabel: string, uri: string): FlexNode {
  return row([label(text, { flex: 1 }), label("›", { flex: 0, color: PAPER.textMuted })], {
    height: "32px",
    alignItems: "center",
    action: openUri(actionLabel, uri),
  });
}

function signinPanel(
  { streak, monthCount, daysInMonth, total }: SigninCounts,
  signinUri: string,
  xpHistoryUri: string
): FlexNode {
  return panel([
    row(
      [
        heading("連續簽到", { flex: 1, gravity: "center" }),
        rich(
          [span(String(streak), { weight: "bold", color: REWARD.ink, size: "lg" }), span(" 天")],
          { align: "end", flex: 0 }
        ),
      ],
      { alignItems: "center" }
    ),
    row([
      note(`本月 ${String(monthCount)}/${String(daysInMonth)} 天`, { flex: 1 }),
      note(`累積 ${String(total)} 天`, { align: "end", flex: 1 }),
    ]),
    divider(),
    linkRow("簽到月曆", "查看簽到月曆", signinUri),
    divider(),
    linkRow("經驗歷程", "查看經驗歷程", xpHistoryUri),
  ]);
}

export function build({
  displayName,
  pictureUrl,
  level,
  expRate,
  expCurrent,
  expNext,
  flags = [],
  today,
  signin = NO_SIGNIN,
  signinUri,
  subscriptionPanel,
  subscriptionBadge,
  xpHistoryUri,
  ...cap
}: ProfileCard): FlexBubble {
  const isMax = expNext === 0 && level > 0;
  const expText = isMax ? "MAX" : `${humanNumber(expCurrent)} / ${humanNumber(expNext)}`;

  const subscription: FlexNode[] = [];
  if (subscriptionPanel) {
    subscription.push(buildSubPanel(subscriptionPanel));
  } else if (subscriptionBadge) {
    subscription.push(
      row([iconChip("ticket", `訂閱中 · ${subscriptionBadge.text}`, REWARD.bg, REWARD.ink)])
    );
  }

  return card({
    title: playerAwning({
      displayName,
      pictureUrl,
      badge: `Lv.${String(level)}`,
      detail: flags.map(({ text }) => text).join(" · "),
      detailIcon: flags[0]?.icon,
    }),
    body: [
      meter("EXP", expText, isMax ? 100 : expRate),
      ...dailyCap(cap),
      ...subscription,
      questRow(today),
      signinPanel(signin, signinUri, xpHistoryUri),
    ],
  });
}
