import config from "config";
import {
  avatar,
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
  secondaryButton,
} from "../../util/flexKit";
import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { MEDAL, REWARD, STAGE, SUCCESS } from "../common/theme";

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

const STATUS_LABEL: Readonly<Record<RaceStatus, string>> = {
  betting: "下注中",
  running: "比賽中",
  finished: "已結束",
};

const PODIUM = [MEDAL.gold, MEDAL.silver, MEDAL.bronze];

const RULES_BUBBLE = generateRulesBubble();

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
    allBubbles.push(
      generateTrackBubble(raceData, rankedRunners, odds),
      generateEventBubble(raceData, events, runners)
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

function progressText({ status, round, betting_end_at }: RaceData): string {
  if (status === "betting") {
    return `截止時間: ${new Date(betting_end_at ?? 0).toLocaleTimeString("zh-TW")}`;
  }
  return status === "running" ? `第 ${String(round)} 回合` : `共 ${String(round)} 回合`;
}

function championPanel({ avatar_url, character_name }: Runner): FlexNode {
  return panel(
    [
      row(
        [
          avatar(avatar_url, "48px", MEDAL.gold),
          column([note("🏆 冠軍", "stage"), heading(character_name, "stage", { size: "md" })], {
            flex: 1,
          }),
        ],
        { spacing: "md", alignItems: "center" }
      ),
    ],
    "stage"
  );
}

function generateTrackBubble(
  raceData: RaceData,
  rankedRunners: readonly Runner[],
  odds: readonly RunnerOdds[]
): FlexBubble {
  const { status } = raceData;
  const winner =
    status === "finished" ? rankedRunners.find(r => r.position >= trackLength) : undefined;
  const oddsMap = new Map(odds.map(o => [o.runnerId, o.odds]));

  return card({
    ground: "stage",
    title: "🏆 蘭德索爾盃",
    aside: STATUS_LABEL[status],
    body: [
      note(progressText(raceData), "stage"),
      ...(winner ? [championPanel(winner)] : []),
      ...rankedRunners.map((runner, index) =>
        generateTrackRow(runner, index, oddsMap.get(runner.id), status === "betting")
      ),
    ],
  });
}

function numberBadge(text: string, color: string | undefined): FlexNode {
  return column(
    [
      {
        type: "text",
        text,
        size: "xs",
        weight: "bold",
        align: "center",
        color: color === undefined ? STAGE.text : REWARD.onMain,
      },
    ],
    {
      width: "22px",
      height: "22px",
      flex: 0,
      cornerRadius: "11px",
      justifyContent: "center",
      backgroundColor: color ?? STAGE.raised,
    }
  );
}

function generateTrackRow(
  { lane, position, stamina, status, character_name, avatar_url }: Runner,
  rankIndex: number,
  odds: string | undefined,
  isBetting: boolean
): FlexNode {
  const statusIcon = status === "stunned" ? " 💫" : status === "slowed" ? " 🐌" : "";
  const isLeading = !isBetting && rankIndex === 0;
  // Betting phase: show character number so users can type .賽跑下注 {number} {amount}
  const badge = isBetting
    ? numberBadge(String(lane), REWARD.main)
    : numberBadge(String(rankIndex + 1), PODIUM[rankIndex]);

  return column(
    [
      row(
        [
          badge,
          avatar(avatar_url, "32px", STAGE.line),
          label(`${character_name}${statusIcon}`, "stage", {
            flex: 1,
            gravity: "center",
            weight: isLeading ? "bold" : "regular",
          }),
          ...(odds === undefined
            ? []
            : [label(`${odds}x`, "stage", { color: STAGE.accent, weight: "bold", flex: 0 })]),
          note(`⚡${String(stamina)}`, "stage", { flex: 0, wrap: false, gravity: "center" }),
        ],
        { spacing: "sm", alignItems: "center" }
      ),
      progressBar(
        Math.round((position / trackLength) * 100),
        "stage",
        isLeading ? STAGE.accent : SUCCESS.onStage
      ),
    ],
    { spacing: "sm" }
  );
}

// ─── History: Recent Finished Races ──────────────────────────

function historyRow({ winner_name, winner_avatar, finished_at, round }: FinishedRace): FlexNode {
  const finishedAt = new Date(finished_at ?? 0).toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return row(
    [
      avatar(winner_avatar, "40px", MEDAL.gold),
      column(
        [
          label(`🏆 ${winner_name}`, "stage", { weight: "bold" }),
          note(`${finishedAt} · ${String(round)} 回合`, "stage"),
        ],
        { flex: 1 }
      ),
    ],
    { spacing: "md", alignItems: "center" }
  );
}

function generateHistoryBubble(recentFinished: readonly FinishedRace[]): FlexBubble {
  return card({
    ground: "stage",
    title: "歷史戰績",
    aside: `最近 ${String(recentFinished.length)} 場`,
    body: recentFinished.flatMap((race, index) =>
      index === 0 ? [historyRow(race)] : [divider("stage"), historyRow(race)]
    ),
  });
}

// ─── Page 2: Event Log ───────────────────────────────────────

/** The first runner an event names. */
function firstTargetId(targetRunners: unknown): unknown {
  const targets: unknown =
    typeof targetRunners === "string" ? JSON.parse(targetRunners) : targetRunners;
  return Array.isArray(targets) ? targets[0] : undefined;
}

function eventRow(event: RaceEvent, runners: readonly Runner[]): FlexNode {
  const targetId = firstTargetId(event.target_runners);
  const avatarUrl = runners.find(r => r.id === targetId)?.avatar_url ?? "";
  return row(
    [
      chip(`R${String(event.round)}`, STAGE.raised, STAGE.accent),
      ...(avatarUrl === "" ? [] : [avatar(avatarUrl, "32px", STAGE.line)]),
      // LINE rejects an empty text.
      note(event.description ?? "—", "stage", { color: STAGE.text, flex: 1, gravity: "center" }),
    ],
    { spacing: "sm", alignItems: "center" }
  );
}

function generateEventBubble(
  raceData: RaceData,
  events: readonly RaceEvent[],
  runners: readonly Runner[]
): FlexBubble {
  const rows = events
    .slice(-8)
    .reverse()
    .map(event => eventRow(event, runners));
  return card({
    ground: "stage",
    title: "戰況播報",
    aside: `共 ${String(events.length)} 則事件`,
    body: rows.length > 0 ? rows : [note("尚無事件", "stage")],
    actions: [raceButton(raceData)],
  });
}

function raceButton({ status }: RaceData): FlexNode {
  return status === "betting"
    ? primaryButton("前往下注", openUri("前往下注", getLiffUri("tall", "/race")))
    : secondaryButton(
        "查看完整資訊",
        openUri("查看完整資訊", getLiffUri("full", "/race")),
        "stage"
      );
}

// ─── Rules: Game Explanation ─────────────────────────────────

function generateRulesBubble(): FlexBubble {
  const sections = [
    ruleSection("基本玩法", [
      "每場比賽 5 位角色參賽",
      "下注期間 4 小時，選角色押注",
      "開跑後每 1 分鐘推進一回合",
      "先到終點的角色獲勝",
    ]),
    ruleSection("下注方式", [
      "指令：.賽跑下注 {編號} {金額}",
      "範例：.賽跑下注 1 500",
      "可對多位角色分別下注",
    ]),
    ruleSection("獎金計算", [
      "同池分帳制（Parimutuel）",
      "總注額扣除 10% 系統抽成",
      "依押注比例分配給中獎者",
      "若無人押中，全額退還",
    ]),
    ruleSection("比賽事件", [
      "絆倒 — 後退 1 格",
      "加速道具 — 前進 2 格",
      "互換位置 — 兩角色交換",
      "大雨 — 全員減速",
      "絆腳索 — 目標暈眩一回合",
    ]),
  ];
  return card({
    ground: "stage",
    title: "遊戲說明",
    aside: "蘭德索爾盃",
    body: sections.flatMap((section, index) =>
      index === 0 ? [section] : [divider("stage"), section]
    ),
  });
}

function ruleSection(title: string, items: readonly string[]): FlexNode {
  return column(
    [
      heading(title, "stage"),
      ...items.map(item => note(`· ${item}`, "stage", { color: STAGE.text })),
    ],
    { spacing: "xs" }
  );
}
