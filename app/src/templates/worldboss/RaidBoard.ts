import {
  card,
  chip,
  column,
  heading,
  hint,
  note,
  openUri,
  panel,
  primaryButton,
  progressBar,
  row,
  secondaryButton,
} from "../../util/flexKit";
import { flexAsset } from "../../util/flexAsset";
import type { FlexNode } from "../common";
import { ACTION, AWNING, CHERRY, MEDAL, PAPER, REWARD } from "../common/theme";

interface BoardEntry {
  name: string;
  score: number;
}

export interface RaidBoardCard {
  today: {
    event: { name: string };
    bossName: string;
    bossImage: string | null;
    dayNo: number;
    puzzle: { weakness: string; move: string; slot: number };
    boss: { isFinal: boolean; maxHp: number; remainingHp: number; kills: number };
  };
  damage: readonly BoardEntry[];
  puzzle: readonly BoardEntry[];
  liffUri: string;
}

const WEAKNESS: Readonly<Record<string, string>> = {
  magic: "魔法",
  physical: "物理",
  front: "前衛",
};
const MOVE: Readonly<Record<string, string>> = {
  smash: "重擊",
  shield: "護盾",
  charge: "蓄力",
};
const MEDALS = [MEDAL.gold, MEDAL.silver, MEDAL.bronze];

const whole = (value: number): string => new Intl.NumberFormat("en-US").format(value);

/** The JPEG copy in app/bot-assets/flex/raid of a picture of the site: LINE does not show WebP. */
function bossPicture(image: string | null): string | null {
  const name = /^\/art\/raid\/([\w-]+)\.webp$/.exec(image ?? "")?.[1];
  return name === undefined ? null : flexAsset(`raid/${name}.jpg`);
}

/** The boss across the card, with chips on its lower left corner. */
function bossHero(image: string | null, badges: readonly FlexNode[]): { hero?: FlexNode } {
  const url = bossPicture(image);
  if (url === null) return {};
  return {
    hero: column(
      [
        { type: "image", url, size: "full", aspectRatio: "4:3", aspectMode: "cover" },
        row(badges, {
          position: "absolute",
          offsetBottom: "10px",
          offsetStart: "12px",
          spacing: "sm",
        }),
      ],
      { paddingAll: "none" }
    ),
  };
}

/** Rounded up, so a boss that still stands never reads 0%. */
function hpBlock({ maxHp, remainingHp }: RaidBoardCard["today"]["boss"]): FlexNode {
  const percent = (remainingHp / maxHp) * 100;
  return column(
    [
      row(
        [
          heading(`剩 ${String(Math.ceil(percent))}%`, { size: "xl", flex: 0 }),
          note(`${whole(remainingHp)} / ${whole(maxHp)}`, {
            align: "end",
            gravity: "bottom",
            flex: 1,
            wrap: false,
          }),
        ],
        { spacing: "md" }
      ),
      progressBar(percent, CHERRY.main),
    ],
    { spacing: "sm" }
  );
}

/** A number in a circle: a rank, or a slot of the team. */
function disc(text: string, backgroundColor: string, color: string): FlexNode {
  return column([{ type: "text", text, size: "xs", weight: "bold", align: "center", color }], {
    width: "20px",
    height: "20px",
    cornerRadius: "10px",
    justifyContent: "center",
    flex: 0,
    backgroundColor,
  });
}

function puzzleCell(name: string, value: string, extra: readonly FlexNode[] = []): FlexNode {
  return column(
    [
      note(name),
      row([heading(value, { size: "md", flex: 0 }), ...extra], {
        spacing: "xs",
        alignItems: "center",
      }),
    ],
    {
      flex: extra.length > 0 ? 3 : 2,
      backgroundColor: PAPER.inset,
      cornerRadius: "12px",
      paddingAll: "10px",
      spacing: "xs",
    }
  );
}

/** 弱點，以及招式會打的號位 */
function puzzleRow({ weakness, move, slot }: RaidBoardCard["today"]["puzzle"]): FlexNode {
  const slots = [0, 1, 2].map(index =>
    index === slot
      ? disc(String(index + 1), CHERRY.main, ACTION.text)
      : disc(String(index + 1), PAPER.card, PAPER.textMuted)
  );
  return row(
    [
      puzzleCell("弱點", WEAKNESS[weakness] ?? weakness),
      puzzleCell("招式", MOVE[move] ?? move, [
        row(slots, { spacing: "xs", justifyContent: "flex-end", flex: 1 }),
      ]),
    ],
    { spacing: "sm" }
  );
}

function board(
  title: string,
  entries: readonly BoardEntry[],
  format: (score: number) => string
): FlexNode {
  return column(
    [
      heading(title),
      ...entries.map(({ name, score }, index) =>
        row(
          [
            disc(String(index + 1), MEDALS[index] ?? PAPER.inset, PAPER.text),
            column(
              [
                note(name, { color: PAPER.text, wrap: false }),
                note(format(score), { weight: "bold", wrap: false }),
              ],
              { flex: 1 }
            ),
          ],
          { spacing: "sm", alignItems: "center" }
        )
      ),
    ],
    { flex: 1, spacing: "sm" }
  );
}

/** `#世界王` while an event runs. Shared by the whole group: nothing about who asked. */
export function generateRaidBoard({ today, damage, puzzle, liffUri }: RaidBoardCard): FlexNode {
  const { boss, dayNo } = today;
  const kills =
    boss.kills > 0 ? [chip(`已討伐 ${String(boss.kills)} 次`, REWARD.main, REWARD.onMain)] : [];
  const hero = bossHero(today.bossImage, [
    chip(today.event.name, AWNING.bg, AWNING.text),
    ...kills,
  ]);
  return card({
    title: today.bossName,
    aside: `${boss.isFinal ? "決戰" : "前哨戰"} 第 ${String(dayNo)} 天`,
    ...hero,
    body: [
      ...(hero.hero || kills.length === 0 ? [] : [row(kills)]),
      hpBlock(boss),
      puzzleRow(today.puzzle),
      damage.length > 0
        ? panel([
            row([board("今日傷害", damage, whole), board("今日解題", puzzle, s => s.toFixed(1))], {
              spacing: "md",
            }),
          ])
        : hint("今天還沒有人出刀", "swords"),
    ],
    actions: [primaryButton("去出刀", openUri("去出刀", liffUri), "swords")],
  });
}

interface Upcoming {
  name: string;
  announcement: string | null;
  bossName: string;
  bossImage: string | null;
  startDate: string;
}

const sleeping: FlexNode = {
  type: "image",
  url: flexAsset("miyakoSleep.png"),
  size: "120px",
  aspectRatio: "1:1",
};

/** `#世界王` between events, with the next one once it has been announced. */
export function generateRaidClosed({
  upcoming,
  liffUri,
}: {
  upcoming: Upcoming | null;
  liffUri: string;
}): FlexNode {
  const actions = [secondaryButton("打開世界王", openUri("打開世界王", liffUri))];
  if (!upcoming) {
    return card({
      size: "kilo",
      title: "世界王",
      body: [sleeping, heading("世界王休息中", { align: "center" })],
      actions,
    });
  }
  const opening = `${upcoming.startDate.slice(5).replace("-", "/")} 開打`;
  const hero = bossHero(upcoming.bossImage, [
    chip(`大王 ${upcoming.bossName}`, AWNING.bg, AWNING.text),
  ]);
  return card({
    title: "世界王預告",
    aside: opening,
    ...hero,
    body: [
      ...(hero.hero ? [] : [sleeping]),
      heading(upcoming.name, { size: "lg", wrap: true }),
      ...(upcoming.announcement === null ? [] : [note(upcoming.announcement)]),
    ],
    actions,
  });
}
