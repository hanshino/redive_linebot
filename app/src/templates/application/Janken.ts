import packageJson from "../../../package.json";
import { getRankImageKey, getRankLabel } from "../../util/jankenRank";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { HERO_SURFACE, SEMANTIC } from "../common/theme";

type HandType = "rock" | "scissors" | "paper" | "random";

// 圖片快取版本綁定套件版本，部署新版才換網址；不要用 Date.now()（每次重啟都會讓 LINE 重抓圖）
const jankenAsset = (baseUrl: string, name: string): string =>
  `${baseUrl}/bot-assets/janken/${name}?v=${packageJson.version}`;

function postbackAction(type: HandType, data: Record<string, unknown>): FlexNode {
  return { type: "postback", label: type, data: JSON.stringify(data) };
}

/** The three hands and the random button under them; `actionOf` is what pressing one sends. */
function handPicker(baseUrl: string, actionOf: (type: HandType) => FlexNode): FlexNode[] {
  const handButton = (type: HandType): FlexNode => ({
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "image",
        url: jankenAsset(baseUrl, `${type}.png`),
        size: "80px",
        aspectMode: "fit",
      },
    ],
    paddingAll: "md",
    backgroundColor: HERO_SURFACE.bgRaised,
    cornerRadius: "lg",
    flex: 1,
    action: actionOf(type),
  });

  return [
    {
      type: "box",
      layout: "horizontal",
      contents: [handButton("rock"), handButton("scissors"), handButton("paper")],
      spacing: "md",
    },
    {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          align: "center",
          text: "交給命運",
          color: HERO_SURFACE.text,
          weight: "bold",
        },
      ],
      paddingAll: "lg",
      margin: "md",
      cornerRadius: "md",
      backgroundColor: HERO_SURFACE.bgButton,
      action: actionOf("random"),
    },
  ];
}

function roundIcon(url: string): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [{ type: "image", url, aspectMode: "cover", aspectRatio: "1:1" }],
    cornerRadius: "100px",
    flex: 1,
  };
}

/** The dark card a match is played on, with a header when it has a title. */
function stageBubble(title: string, contents: FlexNode[]): FlexBubble {
  const bubble: FlexBubble = {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      backgroundColor: HERO_SURFACE.bg,
      contents,
      paddingAll: "lg",
      spacing: "lg",
    },
  };
  if (title === "") return bubble;
  return {
    ...bubble,
    header: {
      type: "box",
      layout: "vertical",
      backgroundColor: HERO_SURFACE.bg,
      contents: [
        {
          type: "text",
          text: title,
          align: "center",
          weight: "bold",
          color: HERO_SURFACE.text,
          size: "lg",
        },
      ],
      paddingAll: "lg",
    },
  };
}

function rankingFooter(label: string): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: HERO_SURFACE.bg,
    contents: [
      {
        type: "button",
        action: {
          type: "uri",
          label,
          uri: getLiffUri("full", "/janken"),
        },
        style: "link",
        color: SEMANTIC.primary.light,
        height: "sm",
      },
    ],
    paddingAll: "sm",
  };
}

export interface DuelCard {
  p1IconUrl: string;
  p2IconUrl: string;
  p1Uid: string;
  p2Uid: string;
  /** The match id */
  uuid: string;
  betAmount?: number;
  title?: string;
  baseUrl: string;
}

/** Duel start card: both players pick their hand on it. */
export function generateDuelCard({
  p1IconUrl,
  p2IconUrl,
  p1Uid,
  p2Uid,
  uuid,
  betAmount = 0,
  title = "",
  baseUrl,
}: DuelCard): FlexBubble {
  const bodyContents: FlexNode[] = [
    {
      type: "box",
      layout: "horizontal",
      contents: [
        roundIcon(p1IconUrl),
        {
          type: "image",
          url: jankenAsset(baseUrl, "vs.png"),
          size: "60px",
          aspectMode: "fit",
          flex: 0,
        },
        roundIcon(p2IconUrl),
      ],
      spacing: "md",
      alignItems: "center",
    },
  ];

  if (betAmount > 0) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text: `賭注：${String(betAmount)} 女神石`,
          align: "center",
          color: HERO_SURFACE.textAccent,
          weight: "bold",
        },
      ],
      margin: "md",
    });
  }

  bodyContents.push(
    ...handPicker(baseUrl, type =>
      postbackAction(type, {
        action: "janken",
        type,
        uuid,
        userId: p1Uid,
        targetUserId: p2Uid,
        betAmount,
      })
    )
  );

  if (betAmount === 0) {
    bodyContents.push({
      type: "text",
      text: "試試 /決鬥 @對手 金額 來下注對決！",
      align: "center",
      color: HERO_SURFACE.textMuted,
      size: "xs",
      margin: "md",
    });
  }

  return stageBubble(title, bodyContents);
}

export interface ArenaCard {
  /** The holder */
  userId: string;
  groupId: string | undefined;
  iconUrl: string;
  title?: string;
  baseUrl: string;
}

/** Arena holder card: challengers and the holder pick their hand on it. */
export function generateArenaCard({
  userId,
  groupId,
  iconUrl,
  title = "",
  baseUrl,
}: ArenaCard): FlexBubble {
  return stageBubble(title, [
    {
      type: "box",
      layout: "horizontal",
      contents: [{ type: "filler" }, roundIcon(iconUrl), { type: "filler" }],
      spacing: "md",
    },
    ...handPicker(baseUrl, type =>
      postbackAction(type, { action: "challenge", type, userId, groupId })
    ),
  ]);
}

type MatchResult = "win" | "lose" | "draw";

export interface ResultCard {
  p1Name: string;
  p2Name: string;
  p1Choice: string;
  p2Choice: string;
  /** From p1's side; p1 is the initiator */
  resultType: MatchResult;
  winnerName: string;
  betAmount?: number;
  betWinAmount?: number;
  baseUrl: string;
  winnerStreak?: number;
  p1EloChange?: number;
  p2EloChange?: number;
  /** null (or absent) when the match moved no Elo: the card then shows no rank */
  p1NewElo?: number | null;
  p2NewElo?: number | null;
}

const RESULT_COLORS: Readonly<Record<MatchResult, string>> = {
  win: HERO_SURFACE.textAccent,
  lose: HERO_SURFACE.textMuted,
  draw: SEMANTIC.primary.light,
};
const OPPOSITE: Readonly<Record<MatchResult, MatchResult>> = {
  win: "lose",
  lose: "win",
  draw: "draw",
};

function rankBadge(baseUrl: string, elo: number): FlexNode[] {
  return [
    {
      type: "image",
      url: jankenAsset(baseUrl, `${getRankImageKey(elo)}.png`),
      size: "30px",
      aspectMode: "fit",
    },
    {
      type: "text",
      text: getRankLabel(elo),
      align: "center",
      color: HERO_SURFACE.textMuted,
      size: "xs",
    },
  ];
}

interface PlayerColumn {
  name: string;
  choice: string;
  result: MatchResult;
  elo: number | null;
}

/** One player's column: the result badge, the hand played and the rank after the match. */
function playerColumn(baseUrl: string, { name, choice, result, elo }: PlayerColumn): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "image",
        url: jankenAsset(baseUrl, `${result}.png`),
        size: "60px",
        aspectMode: "fit",
      },
      {
        type: "text",
        text: name,
        align: "center",
        color: HERO_SURFACE.text,
        size: "sm",
        weight: "bold",
      },
      {
        type: "image",
        url: jankenAsset(baseUrl, `${choice}.png`),
        size: "80px",
        aspectMode: "fit",
      },
      ...(elo === null ? [] : rankBadge(baseUrl, elo)),
    ],
    flex: 1,
    alignItems: "center",
    spacing: "sm",
  };
}

function eloChangeText(name: string, change: number): FlexNode {
  return {
    type: "text",
    text: `${name}: ${change >= 0 ? "+" : ""}${String(change)}`,
    align: "center",
    color: change >= 0 ? SEMANTIC.success.light : SEMANTIC.danger.light,
    size: "xs",
    flex: 1,
  };
}

/** Result card shown after a janken match */
export function generateResultCard({
  p1Name,
  p2Name,
  p1Choice,
  p2Choice,
  resultType,
  winnerName,
  betAmount = 0,
  betWinAmount = 0,
  baseUrl,
  winnerStreak = 0,
  p1EloChange = 0,
  p2EloChange = 0,
  p1NewElo = null,
  p2NewElo = null,
}: ResultCard): FlexBubble {
  const p1 = { name: p1Name, choice: p1Choice, result: resultType, elo: p1NewElo };
  const p2 = { name: p2Name, choice: p2Choice, result: OPPOSITE[resultType], elo: p2NewElo };

  const bodyContents: FlexNode[] = [
    {
      type: "box",
      layout: "horizontal",
      contents: [
        playerColumn(baseUrl, p1),
        {
          type: "text",
          text: "VS",
          align: "center",
          color: HERO_SURFACE.text,
          weight: "bold",
          size: "lg",
          flex: 0,
          gravity: "center",
        },
        playerColumn(baseUrl, p2),
      ],
      spacing: "md",
      alignItems: "center",
    },
    {
      type: "text",
      text: resultType === "draw" ? "平手！" : `${winnerName} 贏了！`,
      align: "center",
      color: RESULT_COLORS[resultType],
      weight: "bold",
      size: "xl",
      margin: "lg",
    },
  ];

  if (betAmount > 0) {
    bodyContents.push({
      type: "text",
      text:
        resultType === "draw"
          ? "賭注已退回雙方"
          : `${winnerName} 贏得了 ${String(betWinAmount)} 女神石！`,
      align: "center",
      color: HERO_SURFACE.textAccent,
      size: "sm",
      margin: "md",
    });
  }

  if (winnerStreak >= 2) {
    bodyContents.push({
      type: "text",
      text: `${winnerName} ${String(winnerStreak)} 連勝中！`,
      align: "center",
      color: SEMANTIC.warning.light,
      size: "sm",
      weight: "bold",
      margin: "md",
    });
  }

  if (p1NewElo !== null) {
    bodyContents.push({
      type: "box",
      layout: "horizontal",
      contents: [eloChangeText(p1Name, p1EloChange), eloChangeText(p2Name, p2EloChange)],
      margin: "md",
    });
  }

  return { ...stageBubble("", bodyContents), footer: rankingFooter("查看競技場排行") };
}

export interface RankCard {
  displayName?: string | undefined;
  rankLabel: string;
  rankImageKey: string;
  elo: number;
  winCount: number;
  loseCount: number;
  drawCount: number;
  winRate: number;
  streak: number;
  maxStreak: number;
  bounty: number;
  /** null in the highest tier */
  eloToNext: number | null;
  /** null for a player without a match */
  serverRank: number | string | null;
  maxBet: number;
  baseUrl: string;
  seasonId?: number | null;
  lifetime?: { win: number; lose: number; draw: number } | null;
  todayReward?: { amount: number } | null;
}

function rankRow(label: string, value: string, color: string): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      { type: "text", text: label, color: HERO_SURFACE.textMuted, size: "xs", flex: 1 },
      { type: "text", text: value, color, size: "xs", align: "end", flex: 2 },
    ],
  };
}

function rankRows({
  bounty,
  maxBet,
  serverRank,
  eloToNext,
  seasonId = null,
  lifetime = null,
  todayReward = null,
}: RankCard): FlexNode[] {
  const { text, textAccent } = HERO_SURFACE;
  const rows = [
    rankRow("懸賞金", `${String(bounty)} 女神石`, text),
    rankRow("最大下注", `${String(maxBet)} 女神石`, text),
  ];
  if (serverRank !== null) rows.push(rankRow("全服排名", `第 ${String(serverRank)} 名`, text));
  if (eloToNext !== null) {
    rows.push(rankRow("距下一段位", `還差 ${String(eloToNext)} 積分`, textAccent));
  }
  if (seasonId !== null) rows.push(rankRow("賽季", `第 ${String(seasonId)} 賽季`, text));
  if (lifetime) {
    const { win, lose, draw } = lifetime;
    const record = `${String(win)} 勝 / ${String(lose)} 敗 / ${String(draw)} 平`;
    rows.push(rankRow("生涯戰績", record, text));
  }
  if (todayReward) {
    rows.push(rankRow("今日獎勵", `+${String(todayReward.amount)} 女神石`, textAccent));
  }
  return rows;
}

function countText(text: string, color: string): FlexNode {
  return { type: "text", text, align: "center", color, size: "sm", flex: 1 };
}

/** 猜拳段位卡 */
export function generateRankCard(card: RankCard): FlexBubble {
  const { displayName = "", rankLabel, rankImageKey, baseUrl } = card;
  const { success, danger, primary, warning } = SEMANTIC;

  const bodyContents: FlexNode[] = [
    {
      type: "box",
      layout: "horizontal",
      contents: [
        { type: "filler" },
        {
          type: "image",
          url: jankenAsset(baseUrl, `${rankImageKey}.png`),
          size: "100px",
          aspectMode: "fit",
          flex: 0,
        },
        { type: "filler" },
      ],
    },
    {
      type: "text",
      text: rankLabel,
      align: "center",
      color: HERO_SURFACE.textAccent,
      weight: "bold",
      size: "xl",
    },
    {
      type: "text",
      text: `積分：${String(card.elo)}`,
      align: "center",
      color: HERO_SURFACE.textMuted,
      size: "sm",
    },
    { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
    {
      type: "box",
      layout: "horizontal",
      contents: [
        countText(`${String(card.winCount)} 勝`, success.light),
        countText(`${String(card.loseCount)} 敗`, danger.light),
        countText(`${String(card.drawCount)} 平`, primary.light),
      ],
      margin: "lg",
    },
    {
      type: "text",
      text: `勝率：${String(card.winRate)}%`,
      align: "center",
      color: HERO_SURFACE.text,
      size: "sm",
      margin: "sm",
    },
    {
      type: "box",
      layout: "horizontal",
      contents: [
        countText(`連勝：${String(card.streak)}`, warning.light),
        countText(`最高：${String(card.maxStreak)}`, warning.light),
      ],
      margin: "sm",
    },
    { type: "separator", color: HERO_SURFACE.divider, margin: "lg" },
    {
      type: "box",
      layout: "vertical",
      contents: rankRows(card),
      margin: "lg",
      spacing: "sm",
    },
  ];
  if (displayName !== "") {
    bodyContents.unshift({
      type: "text",
      text: displayName,
      align: "center",
      color: HERO_SURFACE.text,
      weight: "bold",
      size: "md",
      wrap: true,
    });
  }

  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      backgroundColor: HERO_SURFACE.bg,
      contents: bodyContents,
      paddingAll: "lg",
      spacing: "sm",
    },
    footer: rankingFooter("查看完整排行"),
  };
}
