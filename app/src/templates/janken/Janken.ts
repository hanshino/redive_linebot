import packageJson from "../../../package.json";
import {
  avatar,
  card,
  chip,
  column,
  divider,
  heading,
  keyValue,
  label,
  note,
  openUri,
  panel,
  primaryButton,
  row,
  secondaryButton,
  statCell,
} from "../../util/flexKit";
import { getRankImageKey, getRankLabel } from "../../util/jankenRank";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { CHERRY, PAPER, REWARD, SUCCESS } from "../common/theme";

type HandType = "rock" | "scissors" | "paper" | "random";

// 圖片快取版本綁定套件版本，部署新版才換網址；不要用 Date.now()（每次重啟都會讓 LINE 重抓圖）
const jankenAsset = (baseUrl: string, name: string): string =>
  `${baseUrl}/bot-assets/janken/${name}?v=${packageJson.version}`;

function postbackAction(type: HandType, data: Record<string, unknown>): FlexNode {
  return { type: "postback", label: type, data: JSON.stringify(data) };
}

function picture(baseUrl: string, name: string, size: string): FlexNode {
  return {
    type: "image",
    url: jankenAsset(baseUrl, `${name}.png`),
    size,
    aspectMode: "fit",
    flex: 0,
  };
}

/** The three hands and the random button under them; `actionOf` is what pressing one sends. */
function handPicker(baseUrl: string, actionOf: (type: HandType) => FlexNode): FlexNode[] {
  const handButton = (type: HandType): FlexNode =>
    panel([picture(baseUrl, type, "72px")], {
      flex: 1,
      alignItems: "center",
      action: actionOf(type),
    });

  return [
    row([handButton("rock"), handButton("scissors"), handButton("paper")], { spacing: "sm" }),
    primaryButton("交給命運", actionOf("random")),
  ];
}

function rankingButton(text: string): FlexNode {
  return secondaryButton(text, openUri(text, getLiffUri("full", "/janken")));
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
  const hasBet = betAmount > 0;
  return card({
    title: title === "" ? "猜拳對決" : title,
    body: [
      row(
        [
          avatar(p1IconUrl, "80px", PAPER.frame),
          picture(baseUrl, "vs", "60px"),
          avatar(p2IconUrl, "80px", PAPER.frame),
        ],
        { justifyContent: "space-evenly", alignItems: "center" }
      ),
      ...(hasBet
        ? [
            row([chip(`賭注：${String(betAmount)} 女神石`, REWARD.main, REWARD.onMain)], {
              justifyContent: "center",
            }),
          ]
        : []),
      ...handPicker(baseUrl, type =>
        postbackAction(type, {
          action: "janken",
          type,
          uuid,
          userId: p1Uid,
          targetUserId: p2Uid,
          betAmount,
        })
      ),
      ...(hasBet ? [] : [note("試試 /決鬥 @對手 金額 來下注對決！", { align: "center" })]),
    ],
  });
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
  return card({
    title: title === "" ? "猜拳擂台" : title,
    body: [
      row([avatar(iconUrl, "96px", PAPER.frame)], { justifyContent: "center" }),
      ...handPicker(baseUrl, type =>
        postbackAction(type, { action: "challenge", type, userId, groupId })
      ),
    ],
  });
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

const OPPOSITE: Readonly<Record<MatchResult, MatchResult>> = {
  win: "lose",
  lose: "win",
  draw: "draw",
};

interface PlayerColumn {
  name: string;
  choice: string;
  result: MatchResult;
  /** null when the match moved no Elo */
  elo: number | null;
  eloChange: number;
}

function rankAfterMatch(baseUrl: string, elo: number, change: number): FlexNode[] {
  const gained = change >= 0;
  return [
    picture(baseUrl, getRankImageKey(elo), "32px"),
    note(getRankLabel(elo), { align: "center" }),
    label(`${gained ? "+" : ""}${String(change)}`, {
      align: "center",
      weight: "bold",
      color: gained ? SUCCESS.main : CHERRY.main,
    }),
  ];
}

/** One player's column: the result badge, the hand played and the rank after the match. */
function playerColumn(
  baseUrl: string,
  { name, choice, result, elo, eloChange }: PlayerColumn
): FlexNode {
  return panel(
    [
      picture(baseUrl, result, "56px"),
      label(name, { align: "center", weight: "bold" }),
      picture(baseUrl, choice, "72px"),
      ...(elo === null ? [] : rankAfterMatch(baseUrl, elo, eloChange)),
    ],
    { flex: 1, alignItems: "center" }
  );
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
  const isDraw = resultType === "draw";
  const body: FlexNode[] = [
    heading(isDraw ? "平手！" : `${winnerName} 贏了！`, {
      align: "center",
      size: "xl",
      wrap: true,
      color: isDraw ? PAPER.text : REWARD.ink,
    }),
    row(
      [
        playerColumn(baseUrl, {
          name: p1Name,
          choice: p1Choice,
          result: resultType,
          elo: p1NewElo,
          eloChange: p1EloChange,
        }),
        playerColumn(baseUrl, {
          name: p2Name,
          choice: p2Choice,
          result: OPPOSITE[resultType],
          elo: p2NewElo,
          eloChange: p2EloChange,
        }),
      ],
      { spacing: "sm" }
    ),
  ];
  if (betAmount > 0) {
    const outcome = isDraw
      ? "賭注已退回雙方"
      : `${winnerName} 贏得了 ${String(betWinAmount)} 女神石！`;
    body.push(label(outcome, { align: "center", wrap: true, color: REWARD.ink }));
  }
  if (winnerStreak >= 2) {
    body.push(
      label(`🔥 ${winnerName} ${String(winnerStreak)} 連勝中！`, {
        align: "center",
        weight: "bold",
        wrap: true,
      })
    );
  }
  return card({
    title: "對戰結果",
    body,
    actions: [rankingButton("查看競技場排行")],
  });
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

function rankRows({
  bounty,
  maxBet,
  serverRank,
  eloToNext,
  seasonId = null,
  lifetime = null,
  todayReward = null,
}: RankCard): FlexNode[] {
  const accent = { color: REWARD.ink };
  const rows = [
    keyValue("懸賞金", `${String(bounty)} 女神石`),
    keyValue("最大下注", `${String(maxBet)} 女神石`),
  ];
  if (serverRank !== null) rows.push(keyValue("全服排名", `第 ${String(serverRank)} 名`));
  if (eloToNext !== null) {
    rows.push(keyValue("距下一段位", `還差 ${String(eloToNext)} 積分`, accent));
  }
  if (seasonId !== null) rows.push(keyValue("賽季", `第 ${String(seasonId)} 賽季`));
  if (lifetime) {
    const { win, lose, draw } = lifetime;
    const record = `${String(win)} 勝 / ${String(lose)} 敗 / ${String(draw)} 平`;
    rows.push(keyValue("生涯戰績", record));
  }
  if (todayReward) {
    rows.push(keyValue("今日獎勵", `+${String(todayReward.amount)} 女神石`, accent));
  }
  return rows;
}

/** 猜拳段位卡 */
export function generateRankCard(rankCard: RankCard): FlexBubble {
  const { displayName = "", rankLabel, rankImageKey, baseUrl } = rankCard;
  return card({
    title: displayName === "" ? "猜拳段位" : displayName,
    body: [
      row(
        [
          picture(baseUrl, rankImageKey, "88px"),
          column(
            [
              heading(rankLabel, { size: "xl", wrap: true }),
              label(`積分：${String(rankCard.elo)}`),
              note(`勝率：${String(rankCard.winRate)}%`),
            ],
            { flex: 1, spacing: "xs" }
          ),
        ],
        { spacing: "lg", alignItems: "center" }
      ),
      row(
        [
          statCell(String(rankCard.winCount), "勝", SUCCESS.main),
          statCell(String(rankCard.loseCount), "敗", CHERRY.main),
          statCell(String(rankCard.drawCount), "平"),
        ],
        { spacing: "sm" }
      ),
      row(
        [
          statCell(String(rankCard.streak), "目前連勝", REWARD.ink),
          statCell(String(rankCard.maxStreak), "最高連勝", REWARD.ink),
        ],
        { spacing: "sm" }
      ),
      divider(),
      ...rankRows(rankCard),
    ],
    actions: [rankingButton("查看完整排行")],
  });
}
