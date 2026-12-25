import config from "config";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { HERO_SURFACE, MEDAL, PALETTE, SEMANTIC } from "../common/theme";

type RaceStatus = "betting" | "running" | "finished";

interface RaceData {
  status: RaceStatus;
  round: number;
  betting_end_at: Date | null;
}

interface Runner {
  id: number;
  lane: number;
  position: number;
  stamina: number;
  status: "normal" | "slowed" | "stunned";
  character_name: string;
  avatar_url: string | null;
}

interface RaceEvent {
  round: number;
  /** runner ids: a JSON column, parsed or not */
  target_runners: unknown;
  description: string | null;
}

interface RunnerOdds {
  runnerId: number;
  odds: string;
}

export interface RaceCard {
  raceData: RaceData;
  runners: readonly Runner[];
  events: readonly RaceEvent[];
  odds: readonly RunnerOdds[];
}

export interface FinishedRace {
  round: number;
  finished_at: Date | null;
  winner_name: string;
  winner_avatar: string | null;
}

export interface RaceCarousel {
  type: "flex";
  altText: string;
  contents: { type: "carousel"; contents: FlexBubble[] };
}

const trackLength = config.get<number>("minigame.race.trackLength");
const FALLBACK_AVATAR = "https://i.imgur.com/SGDoCtd.png";

const STATUS_LABEL: Readonly<Record<RaceStatus, string>> = {
  betting: "下注中",
  running: "比賽中",
  finished: "已結束",
};

const STATUS_COLOR: Readonly<Record<RaceStatus, string>> = {
  betting: SEMANTIC.warning.main,
  running: SEMANTIC.success.main,
  finished: PALETTE.gray700,
};

const RANK_COLORS = [MEDAL.gold, MEDAL.silver, MEDAL.bronze, PALETTE.gray700, PALETTE.gray700];

const RULES_BUBBLE = generateRulesBubble();

/** The picture at `url`, or the stand-in when there is none. */
function avatarOr(url: string | null): string {
  return url === null || url === "" ? FALLBACK_AVATAR : url;
}

/**
 * Generate race Flex Message carousel
 */
export function generateRaceCarousel(
  races: readonly RaceCard[],
  recentFinished: readonly FinishedRace[] = []
): RaceCarousel {
  const allBubbles = [RULES_BUBBLE];

  for (const { raceData, runners, events, odds } of races) {
    const rankedRunners = [...runners].sort((a, b) =>
      raceData.status === "betting" ? a.lane - b.lane : b.position - a.position
    );

    // Active races: track (with stamina + odds) + events
    const footer = generateFooter(raceData);
    allBubbles.push(
      generateTrackBubble(raceData, rankedRunners, odds),
      generateEventBubble(events, runners, footer)
    );
  }

  // Append history bubble if there are finished races
  if (recentFinished.length > 0) {
    allBubbles.push(generateHistoryBubble(recentFinished));
  }

  // LINE carousel max 12 bubbles
  const bubbles = allBubbles.slice(0, 12);

  const [first] = races;
  const altStatus = first ? STATUS_LABEL[first.raceData.status] : "歷史戰績";

  return {
    type: "flex",
    altText: `🏆 蘭德索爾盃 - ${altStatus}`,
    contents: {
      type: "carousel",
      contents: bubbles,
    },
  };
}

// ─── Page 1: Race Track ──────────────────────────────────────

function generateTrackBubble(
  raceData: RaceData,
  rankedRunners: readonly Runner[],
  odds: readonly RunnerOdds[]
): FlexBubble {
  const statusLabel = STATUS_LABEL[raceData.status];
  const statusColor = STATUS_COLOR[raceData.status];
  const winner = rankedRunners.find(r => r.position >= trackLength);

  let subtitle: string;
  if (raceData.status === "betting") {
    const endTime = new Date(raceData.betting_end_at ?? 0).toLocaleTimeString("zh-TW");
    subtitle = `截止時間: ${endTime}`;
  } else if (raceData.status === "running") {
    subtitle = `第 ${String(raceData.round)} 回合`;
  } else {
    subtitle = `共 ${String(raceData.round)} 回合`;
  }

  // Winner highlight section (only when finished)
  const winnerSection: FlexNode[] =
    winner && raceData.status === "finished"
      ? [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "image",
                url: avatarOr(winner.avatar_url),
                size: "xs",
                aspectMode: "cover",
                aspectRatio: "1:1",
                flex: 0,
              },
              {
                type: "box",
                layout: "vertical",
                contents: [
                  {
                    type: "text",
                    text: "🏆 冠軍",
                    size: "xs",
                    color: MEDAL.gold,
                  },
                  {
                    type: "text",
                    text: winner.character_name,
                    size: "md",
                    color: MEDAL.gold,
                    weight: "bold",
                  },
                ],
                margin: "md",
              },
            ],
            alignItems: "center",
            backgroundColor: HERO_SURFACE.bgRaised,
            cornerRadius: "lg",
            paddingAll: "md",
            margin: "md",
          },
          { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
        ]
      : [];

  const oddsMap = new Map(odds.map(o => [o.runnerId, o.odds]));
  const isBetting = raceData.status === "betting";
  const trackRows = rankedRunners.map((runner, index) =>
    generateTrackRow(runner, index, oddsMap.get(runner.id), isBetting)
  );

  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "box",
          layout: "horizontal",
          contents: [
            {
              type: "text",
              text: "🏆 蘭德索爾盃",
              weight: "bold",
              size: "lg",
              color: HERO_SURFACE.text,
              flex: 1,
            },
            {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "text",
                  text: statusLabel,
                  size: "xs",
                  color: HERO_SURFACE.text,
                  align: "center",
                },
              ],
              backgroundColor: statusColor,
              cornerRadius: "md",
              paddingAll: "xs",
              width: "60px",
            },
          ],
          alignItems: "center",
        },
        {
          type: "text",
          text: subtitle,
          size: "sm",
          color: HERO_SURFACE.textMuted,
          margin: "sm",
        },
      ],
      backgroundColor: HERO_SURFACE.bg,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: [...winnerSection, ...trackRows],
      backgroundColor: HERO_SURFACE.bgAlt,
      paddingAll: "lg",
      spacing: "md",
    },
  };
}

function generateTrackRow(
  runner: Runner,
  rankIndex: number,
  odds: string | undefined,
  isBetting: boolean
): FlexNode {
  const isWinner = runner.position >= trackLength;
  const isStunned = runner.status === "stunned";
  const isSlowed = runner.status === "slowed";

  const statusIcon = isStunned ? " 💫" : isSlowed ? " 🐌" : "";
  // Betting phase: show character number so users can type .賽跑下注 {number} {amount}
  const rankNum = String(isBetting ? runner.lane : rankIndex + 1);
  const rankBgColor = isBetting
    ? SEMANTIC.primary.main
    : (RANK_COLORS[rankIndex] ?? PALETTE.gray700);
  // 金銀銅底色上用深色字，其餘用白字
  const rankTextColor = !isBetting && rankIndex < 3 ? HERO_SURFACE.bg : PALETTE.white;
  const nameColor = isWinner
    ? MEDAL.gold
    : rankIndex < 3
      ? HERO_SURFACE.text
      : HERO_SURFACE.textMuted;
  const barColor = isWinner
    ? MEDAL.gold
    : rankIndex === 0
      ? SEMANTIC.success.light
      : rankIndex < 3
        ? SEMANTIC.primary.light
        : PALETTE.gray500;

  // Right side: odds + stamina
  const rightContents: FlexNode[] = [];
  if (odds !== undefined) {
    rightContents.push({
      type: "text",
      text: `${odds}x`,
      size: "xs",
      color: MEDAL.gold,
      align: "end",
      gravity: "center",
      flex: 0,
    });
  }
  rightContents.push({
    type: "text",
    text: `⚡${String(runner.stamina)}`,
    size: "xs",
    color: HERO_SURFACE.textMuted,
    align: "end",
    gravity: "center",
    flex: 0,
  });

  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "box",
            layout: "vertical",
            contents: [
              {
                type: "text",
                text: rankNum,
                size: "xs",
                color: rankTextColor,
                align: "center",
                weight: "bold",
              },
            ],
            width: "20px",
            height: "20px",
            backgroundColor: rankBgColor,
            cornerRadius: "sm",
            justifyContent: "center",
            flex: 0,
          },
          {
            type: "image",
            url: avatarOr(runner.avatar_url),
            size: "xs",
            aspectMode: "cover",
            aspectRatio: "1:1",
            flex: 0,
          },
          {
            type: "text",
            text: `${runner.character_name}${statusIcon}`,
            size: "xs",
            color: nameColor,
            weight: isWinner ? "bold" : "regular",
            flex: 1,
            margin: "sm",
            gravity: "center",
          },
          ...rightContents,
        ],
        alignItems: "center",
        spacing: "sm",
      },
      {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "box",
            layout: "vertical",
            contents: [],
            backgroundColor: barColor,
            height: "6px",
            cornerRadius: "sm",
            width: `${String(Math.round((runner.position / trackLength) * 100))}%`,
          },
        ],
        backgroundColor: HERO_SURFACE.bgRaised,
        height: "6px",
        cornerRadius: "sm",
        margin: "md",
      },
    ],
  };
}

// ─── History: Recent Finished Races ──────────────────────────

function generateHistoryBubble(recentFinished: readonly FinishedRace[]): FlexBubble {
  const rows = recentFinished.map((r, i): FlexNode => {
    const finishedAt = new Date(r.finished_at ?? 0).toLocaleString("zh-TW", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    return {
      type: "box",
      layout: "horizontal",
      contents: [
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: `#${String(i + 1)}`,
              size: "xs",
              color: HERO_SURFACE.textMuted,
              align: "center",
            },
          ],
          width: "28px",
          justifyContent: "center",
          flex: 0,
        },
        {
          type: "image",
          url: avatarOr(r.winner_avatar),
          size: "xs",
          aspectMode: "cover",
          aspectRatio: "1:1",
          flex: 0,
        },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: `🏆 ${r.winner_name}`,
              size: "sm",
              color: i === 0 ? MEDAL.gold : HERO_SURFACE.text,
              weight: i === 0 ? "bold" : "regular",
            },
            {
              type: "text",
              text: `${finishedAt} · ${String(r.round)} 回合`,
              size: "xs",
              color: HERO_SURFACE.textMuted,
              margin: "xs",
            },
          ],
          flex: 1,
          margin: "md",
          justifyContent: "center",
        },
      ],
      alignItems: "center",
      spacing: "sm",
      paddingAll: "sm",
    };
  });

  // Add separators between rows
  const bodyContents: FlexNode[] = [];
  rows.forEach((row, i) => {
    bodyContents.push(row);
    if (i < rows.length - 1) {
      bodyContents.push({ type: "separator", color: HERO_SURFACE.bgRaised });
    }
  });

  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text: "🏆 歷史戰績",
          weight: "bold",
          size: "lg",
          color: HERO_SURFACE.text,
        },
        {
          type: "text",
          text: `最近 ${String(recentFinished.length)} 場`,
          size: "sm",
          color: HERO_SURFACE.textMuted,
          margin: "sm",
        },
      ],
      backgroundColor: HERO_SURFACE.bg,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: bodyContents,
      backgroundColor: HERO_SURFACE.bgAlt,
      paddingAll: "md",
      spacing: "none",
    },
  };
}

// ─── Page 2: Event Log ───────────────────────────────────────

/** The first runner an event names. */
function firstTargetId(targetRunners: unknown): unknown {
  const targets: unknown =
    typeof targetRunners === "string" ? JSON.parse(targetRunners) : targetRunners;
  return Array.isArray(targets) ? targets[0] : undefined;
}

function generateEventBubble(
  events: readonly RaceEvent[],
  runners: readonly Runner[],
  footer: FlexNode
): FlexBubble {
  const recentEvents = events.slice(-8).reverse();

  const rows = recentEvents.map((event): FlexNode => {
    const targetId = firstTargetId(event.target_runners);
    const avatarUrl = runners.find(r => r.id === targetId)?.avatar_url ?? "";

    return {
      type: "box",
      layout: "horizontal",
      contents: [
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: `R${String(event.round)}`,
              size: "xs",
              color: MEDAL.gold,
              align: "center",
              weight: "bold",
            },
          ],
          width: "36px",
          justifyContent: "center",
          backgroundColor: HERO_SURFACE.bgRaised,
          cornerRadius: "sm",
          paddingAll: "xs",
          flex: 0,
        },
        ...(avatarUrl !== ""
          ? [
              {
                type: "image",
                url: avatarUrl,
                size: "xs",
                aspectMode: "cover",
                aspectRatio: "1:1",
                flex: 0,
              },
            ]
          : []),
        {
          type: "text",
          text: event.description,
          size: "xs",
          color: HERO_SURFACE.text,
          wrap: true,
          flex: 1,
          margin: "sm",
          gravity: "center",
        },
      ],
      alignItems: "center",
      spacing: "sm",
      paddingBottom: "sm",
      paddingTop: "sm",
    };
  });

  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text: "戰況播報",
          weight: "bold",
          size: "lg",
          color: HERO_SURFACE.text,
        },
        {
          type: "text",
          text: `共 ${String(events.length)} 則事件`,
          size: "sm",
          color: HERO_SURFACE.textMuted,
          margin: "sm",
        },
      ],
      backgroundColor: HERO_SURFACE.bg,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents:
        rows.length > 0
          ? rows
          : [{ type: "text", text: "尚無事件", color: HERO_SURFACE.textMuted, size: "sm" }],
      backgroundColor: HERO_SURFACE.bgAlt,
      paddingAll: "lg",
      spacing: "none",
    },
    footer,
  };
}

// ─── Rules: Game Explanation ─────────────────────────────────

function generateRulesBubble(): FlexBubble {
  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text: "遊戲說明",
          weight: "bold",
          size: "lg",
          color: HERO_SURFACE.text,
        },
        {
          type: "text",
          text: "蘭德索爾盃 玩法介紹",
          size: "sm",
          color: HERO_SURFACE.textMuted,
          margin: "sm",
        },
      ],
      backgroundColor: HERO_SURFACE.bg,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        ruleSection("基本玩法", [
          "每場比賽 5 位角色參賽",
          "下注期間 4 小時，選角色押注",
          "開跑後每 1 分鐘推進一回合",
          "先到終點的角色獲勝",
        ]),
        { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
        ruleSection("下注方式", [
          "指令：.賽跑下注 {編號} {金額}",
          "範例：.賽跑下注 1 500",
          "可對多位角色分別下注",
        ]),
        { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
        ruleSection("獎金計算", [
          "同池分帳制（Parimutuel）",
          "總注額扣除 10% 系統抽成",
          "依押注比例分配給中獎者",
          "若無人押中，全額退還",
        ]),
        { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
        ruleSection("比賽事件", [
          "絆倒 — 後退 1 格",
          "加速道具 — 前進 2 格",
          "互換位置 — 兩角色交換",
          "大雨 — 全員減速",
          "絆腳索 — 目標暈眩一回合",
        ]),
      ],
      backgroundColor: HERO_SURFACE.bgAlt,
      paddingAll: "lg",
      spacing: "md",
    },
  };
}

function ruleSection(title: string, items: readonly string[]): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text: title,
        size: "sm",
        color: MEDAL.gold,
        weight: "bold",
        margin: "md",
      },
      ...items.map(item => ({
        type: "text",
        text: `· ${item}`,
        size: "xs",
        color: HERO_SURFACE.text,
        wrap: true,
        margin: "sm",
      })),
    ],
  };
}

// ─── Shared Footer ───────────────────────────────────────────

function generateFooter(raceData: RaceData): FlexNode {
  const isBetting = raceData.status === "betting";
  const liffUrl = isBetting ? getLiffUri("tall", "/race") : getLiffUri("full", "/race");

  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "button",
        action: {
          type: "uri",
          label: isBetting ? "🎰 前往下注" : "📱 查看完整資訊",
          uri: liffUrl,
        },
        style: "primary",
        color: isBetting ? SEMANTIC.secondary.main : SEMANTIC.primary.main,
        height: "sm",
      },
    ],
    backgroundColor: HERO_SURFACE.bg,
    paddingAll: "md",
  };
}
