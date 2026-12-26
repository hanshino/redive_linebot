import { flexAsset } from "../../util/flexAsset";
import {
  card,
  chip,
  column,
  heading,
  note,
  openUri,
  panel,
  primaryButton,
  progressBar,
  rich,
  row,
  secondaryButton,
  span,
} from "../../util/flexKit";
import type { FlexNode } from "../common";
import { CHERRY, STAGE, STAGE_VEIL, SUCCESS } from "../common/theme";

/** The boss as the season snapshot holds it. */
interface BossCard {
  position: number;
  name: string;
  /** Whatever the snapshot stored: httpsImageUrl decides whether it can be shown. */
  image?: unknown;
  description: string | null;
}

interface RoundCard {
  id: number | string;
  cycle_no: number;
  max_hp: number | string;
  current_hp: number | string;
  cleared_at: Date | null;
  pending_effects?: PendingEffects;
}

interface PendingEffects {
  banner: number;
  seal: number;
}

interface Hp {
  currentHp: bigint;
  maxHp: bigint;
}

export interface BattleStatusCard {
  /** Accepted, deliberately not rendered: see generateBattleStatusBubble. */
  season?: unknown;
  round: RoundCard;
  boss: BossCard;
  liffUri: string;
  attackEnabled?: boolean;
}

export interface WorldBossReply {
  status: { season?: object | null; ended: boolean; rounds?: (RoundCard & BossCard)[] } | null;
  liffUri: string;
  attackEnabled?: boolean;
}

const MAX_BOSS_DESCRIPTION_BYTES = 2048;
const MAX_IMAGE_URL_LENGTH = 2000;
// A 1% sliver is invisible at kilo width, so a live boss always keeps a readable stub.
const MIN_HP_BAR_PERCENT = 2;

/**
 * HP tiers double as the card's status read: green is safe, yellow is halfway, cherry is
 * nearly down. The lowest tier also covers 0% on a boss that is still alive (a rounding
 * artefact on a huge HP pool).
 */
function hpColor(percent: number): string {
  if (percent > 60) return SUCCESS.onStage;
  return percent > 30 ? STAGE.accent : CHERRY.onStage;
}

function formatNumber(value: bigint): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function worldBossUri(liffUri: string): string {
  let uri: URL;
  try {
    uri = new URL(liffUri);
  } catch (error) {
    throw new Error("INVALID_LIFF_URI", { cause: error });
  }
  if (uri.protocol !== "https:") throw new Error("INVALID_LIFF_URI");
  const path = uri.pathname.replace(/\/$/, "");
  uri.pathname = path.endsWith("/worldboss") ? path : `${path}/worldboss`;
  return uri.toString();
}

/**
 * LINE rejects the whole message if an image url is malformed or non-HTTPS, so an
 * unusable snapshot url has to drop the component rather than fail the bubble.
 */
function httpsImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  return url.protocol === "https:" ? url.toString() : null;
}

function truncateUtf8(value: string | null, maxBytes: number): string {
  const text = value ?? "";
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;

  let bytes = 0;
  let truncated = "";
  for (const character of text) {
    const characterBytes = Buffer.byteLength(character, "utf8");
    if (bytes + characterBytes > maxBytes - Buffer.byteLength("…", "utf8")) break;
    truncated += character;
    bytes += characterBytes;
  }
  return `${truncated}…`;
}

function decimalToBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

function roundedPercent(numerator: bigint, denominator: bigint): number {
  return Number((numerator * 100n + denominator / 2n) / denominator);
}

function validateRound(round: RoundCard): Hp {
  const maxHp = decimalToBigInt(round.max_hp);
  const currentHp = decimalToBigInt(round.current_hp);
  if (maxHp === null || maxHp <= 0n) throw new Error("INVALID_MAX_HP");
  if (currentHp === null || currentHp < 0n || currentHp > maxHp) {
    throw new Error("INVALID_CURRENT_HP");
  }
  return { maxHp, currentHp };
}

/** Over the art of a cleared boss: Flex images have no opacity, so a real box dims it. */
function clearedStamp(): FlexNode {
  return column([row([chip("已擊破", SUCCESS.onStage, STAGE.inset)])], {
    position: "absolute",
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: STAGE_VEIL,
  });
}

/**
 * Boss art comes from the season snapshot (`round.image`), never the live catalog,
 * so a bubble always shows the boss as it was when the season opened.
 */
function bossHero(image: unknown, cleared: boolean): FlexNode | null {
  const url = httpsImageUrl(image);
  if (url === null) return null;
  return column(
    [
      { type: "image", url, size: "full", aspectRatio: "20:13", aspectMode: "cover" },
      ...(cleared ? [clearedStamp()] : []),
    ],
    { paddingAll: "none" }
  );
}

function hpBlock({ currentHp, maxHp }: Hp): FlexNode {
  const percent = roundedPercent(currentHp, maxHp);
  const color = hpColor(percent);
  return column(
    [
      row(
        [
          rich(
            [
              span(String(percent), { size: "3xl", weight: "bold", color }),
              span("%", { size: "sm", weight: "bold", color }),
            ],
            "stage",
            { flex: 0 }
          ),
          note(`${formatNumber(currentHp)}\n/ ${formatNumber(maxHp)}`, "stage", {
            align: "end",
            gravity: "bottom",
            flex: 1,
          }),
        ],
        { alignItems: "flex-end" }
      ),
      progressBar(Math.max(percent, MIN_HP_BAR_PERCENT), "stage", color),
    ],
    { spacing: "sm" }
  );
}

function clearedPanel(maxHp: bigint): FlexNode {
  return panel(
    [
      row([
        heading("✓ 討伐完成", "stage", { color: SUCCESS.onStage, flex: 0 }),
        note(`0 / ${formatNumber(maxHp)}`, "stage", { align: "end", gravity: "center", flex: 1 }),
      ]),
    ],
    "stage"
  );
}

function pendingEffectsRow({ banner, seal }: PendingEffects): FlexNode[] {
  const labels = [
    { name: "鼓舞", count: banner },
    { name: "魔力刻印", count: seal },
  ]
    .filter(({ count }) => count > 0)
    .map(({ name, count }) => `${name} ×${String(count)}`);
  return labels.length > 0 ? [note(`待接力：${labels.join("、")}`, "stage")] : [];
}

// Only one attack action exists in the UI. The postback still sends attackType:
// "skill" — the backend keeps accepting the retired "standard" value purely so old
// Flex cards already sitting in LINE chat history don't silently stop responding.
function attackButton(roundId: RoundCard["id"]): FlexNode {
  return primaryButton("⚔️ 攻擊", {
    type: "postback",
    label: "⚔️ 攻擊",
    data: JSON.stringify({ action: "worldBossAttack", roundId, attackType: "skill" }),
  });
}

/**
 * A public group card. Every field here is shared world state — season, cycle, boss
 * snapshot, HP, cleared. No viewer-specific data (quota, EXP, rewards, personal
 * damage) may be added; the LIFF board is where personal state belongs.
 *
 * `season` is still accepted by the caller but is deliberately not rendered: the
 * carousel shows five cards of the same season, so repeating its name five times
 * spends the card's largest type on the least useful word.
 */
export function generateBattleStatusBubble({
  round,
  boss,
  liffUri,
  attackEnabled = false,
}: BattleStatusCard): FlexNode {
  const hp = validateRound(round);
  const description = truncateUtf8(boss.description, MAX_BOSS_DESCRIPTION_BYTES);
  const cleared = hp.currentHp === 0n || Boolean(round.cleared_at);
  const hero = bossHero(boss.image, cleared);
  const board = secondaryButton(
    "開啟戰況板",
    openUri("開啟戰況板", worldBossUri(liffUri)),
    "stage"
  );

  return card({
    ground: "stage",
    size: "kilo",
    title: boss.name,
    aside: `第 ${String(round.cycle_no)} 輪 · ${String(boss.position)} 號`,
    ...(hero ? { hero } : {}),
    body: [
      ...(description === "" ? [] : [note(description, "stage", { maxLines: 2 })]),
      cleared ? clearedPanel(hp.maxHp) : hpBlock(hp),
      ...(!cleared && round.pending_effects ? pendingEffectsRow(round.pending_effects) : []),
    ],
    actions: !cleared && attackEnabled ? [attackButton(round.id), board] : [board],
  });
}

export function generateNoActiveSeasonBubble({
  ended,
  liffUri,
}: {
  ended: boolean;
  liffUri: string;
}): FlexNode {
  const headline = ended ? "世界王賽季已結束" : "目前沒有進行中的世界王賽季";
  const detail = ended ? "結算完成後可在戰況頁查看最新結果。" : "敬請期待下一次全服討伐。";

  return card({
    ground: "stage",
    size: "kilo",
    title: "世界王",
    body: [
      { type: "image", url: flexAsset("miyakoSleep.png"), size: "120px", aspectRatio: "1:1" },
      heading(headline, "stage", { align: "center", wrap: true }),
      note(detail, "stage", { align: "center" }),
    ],
    actions: [
      secondaryButton("查看世界王戰況", openUri("查看世界王戰況", worldBossUri(liffUri)), "stage"),
    ],
  });
}

/**
 * The `#世界王` group reply. Public state only — the settled-reward card and the
 * attack-result card were personal state and now live in LIFF, so this returns
 * either the five-boss board or the no-season notice and nothing else.
 */
export function generateWorldBossReply({
  status,
  liffUri,
  attackEnabled = false,
}: WorldBossReply): FlexNode {
  const ended = status?.ended ?? false;
  const rounds = status?.rounds ?? [];
  if (!status?.season || ended || rounds.length !== 5) {
    return generateNoActiveSeasonBubble({ ended, liffUri });
  }
  return {
    type: "carousel",
    contents: rounds
      .toSorted((left, right) => left.position - right.position)
      .map(round => generateBattleStatusBubble({ round, boss: round, liffUri, attackEnabled })),
  };
}
