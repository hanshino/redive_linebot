import {
  card,
  chip,
  column,
  divider,
  heading,
  label,
  note,
  openUri,
  panel,
  primaryButton,
  progressBar,
  row,
} from "../../util/flexKit";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { ACTION, RARITY } from "../common/theme";

interface AchievementItem {
  icon: string;
  name: string;
}

interface RecentUnlock extends AchievementItem {
  rarity: number;
  unlocked_at: Date;
}

interface NearCompletion extends AchievementItem {
  current_value: number;
  target_value: number;
}

interface TitleItem extends AchievementItem {
  rarity: number;
}

export interface AchievementSummary {
  total: number;
  unlocked: number;
  percentage: number;
  recentUnlocks: readonly RecentUnlock[];
  nearCompletion: readonly NearCompletion[];
  displayName?: string | undefined;
}

const COMMON = { color: RARITY.common, label: "普通" };
const RARITIES = [
  COMMON,
  { color: RARITY.rare, label: "稀有" },
  { color: RARITY.epic, label: "史詩" },
  { color: RARITY.legendary, label: "傳說" },
];

function iconText(icon: string): FlexNode {
  return { type: "text", text: icon, size: "lg", flex: 0, gravity: "center" };
}

function rarityChip(rarity: number): FlexNode {
  const { color, label: name } = RARITIES[rarity] ?? COMMON;
  return chip(name, color, ACTION.text);
}

function listPanel(rows: readonly FlexNode[]): FlexNode {
  return panel(rows.flatMap((item, index) => (index === 0 ? [item] : [divider(), item])));
}

export function generateSummaryFlex({
  total,
  unlocked,
  percentage,
  recentUnlocks,
  nearCompletion,
  displayName,
}: AchievementSummary): FlexBubble {
  const body: FlexNode[] = [
    column(
      [
        row(
          [
            heading(`${String(unlocked)} / ${String(total)}`, "paper", { size: "xxl", flex: 1 }),
            note(`${String(percentage)}% 完成`, "paper", {
              flex: 0,
              wrap: false,
              gravity: "bottom",
            }),
          ],
          { alignItems: "flex-end" }
        ),
        progressBar(percentage),
      ],
      { spacing: "sm" }
    ),
  ];
  if (recentUnlocks.length > 0) {
    body.push(heading("最近解鎖"), listPanel(recentUnlocks.map(recentRow)));
  }
  if (nearCompletion.length > 0) {
    body.push(heading("即將達成"), listPanel(nearCompletion.map(nearRow)));
  }

  return card({
    title: displayName === undefined || displayName === "" ? "成就系統" : `${displayName} 的成就`,
    body,
    actions: [
      primaryButton("查看所有成就", openUri("查看所有成就", getLiffUri("full", "/achievements"))),
    ],
  });
}

function recentRow({ icon, name, rarity, unlocked_at }: RecentUnlock): FlexNode {
  return row(
    [
      iconText(icon),
      column([label(name, "paper", { weight: "bold" }), note(getTimeAgo(unlocked_at))], {
        flex: 1,
      }),
      rarityChip(rarity),
    ],
    { spacing: "md", alignItems: "center" }
  );
}

function nearRow({ icon, name, current_value, target_value }: NearCompletion): FlexNode {
  const percent = Math.min(Math.round((current_value / target_value) * 100), 99);
  return row(
    [
      iconText(icon),
      column(
        [
          row([
            label(name, "paper", { weight: "bold", flex: 1 }),
            note(`${String(percent)}%`, "paper", { flex: 0, wrap: false, gravity: "center" }),
          ]),
          progressBar(percent),
        ],
        { flex: 1, spacing: "xs" }
      ),
    ],
    { spacing: "md", alignItems: "center" }
  );
}

export function generateTitlesFlex(titles: readonly TitleItem[]): FlexBubble {
  const rows = titles.map(({ icon, name, rarity }) =>
    row(
      [iconText(icon), label(name, "paper", { flex: 1, gravity: "center" }), rarityChip(rarity)],
      {
        spacing: "md",
        alignItems: "center",
      }
    )
  );
  return card({ title: "我的稱號", aside: `${String(titles.length)} 個`, body: [listPanel(rows)] });
}

export function generateNoDataText(): string {
  return "還沒有任何成就，快去探索各種功能吧！";
}

export function generateNoTitlesText(): string {
  return "目前沒有持有任何稱號";
}

function getTimeAgo(date: Date): string {
  const diff = Date.now() - new Date(date).getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 7) return `${String(days)} 天前`;
  if (days < 30) return `${String(Math.floor(days / 7))} 週前`;
  return `${String(Math.floor(days / 30))} 月前`;
}
