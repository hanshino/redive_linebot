import {
  card,
  column,
  divider,
  heading,
  keyValue,
  note,
  openUri,
  primaryButton,
  progressBar,
  row,
  secondaryButton,
} from "../../util/flexKit";
import { flexAsset } from "../../util/flexAsset";
import type { FlexNode } from "../common";
import { CHERRY } from "../common/theme";

interface BoardEntry {
  name: string;
  score: number;
}

export interface RaidBoardCard {
  today: {
    bossName: string;
    dayNo: number;
    puzzle: { weakness: string; move: string; slot: number };
    boss: { isFinal: boolean; maxHp: number; remainingHp: number };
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

const whole = (value: number): string => new Intl.NumberFormat("en-US").format(value);

function board(
  title: string,
  entries: readonly BoardEntry[],
  format: (score: number) => string
): FlexNode[] {
  if (entries.length === 0) return [];
  return [
    divider(),
    heading(title),
    ...entries.map(({ name, score }, index) =>
      keyValue(`${String(index + 1)}. ${name}`, format(score))
    ),
  ];
}

/** `#世界王` while an event runs. Shared by the whole group: nothing about who asked. */
export function generateRaidBoard({ today, damage, puzzle, liffUri }: RaidBoardCard): FlexNode {
  const { boss, dayNo } = today;
  const { weakness, move, slot } = today.puzzle;
  const hp =
    boss.remainingHp === 0 ? "已打倒" : `${whole(boss.remainingHp)} / ${whole(boss.maxHp)}`;
  return card({
    size: "kilo",
    title: today.bossName,
    aside: `${boss.isFinal ? "決戰" : "前哨戰"} 第 ${String(dayNo)} 天`,
    body: [
      column(
        [
          row([
            note("血量", { flex: 0, wrap: false }),
            note(hp, { align: "end", flex: 1, weight: "bold" }),
          ]),
          progressBar((boss.remainingHp / boss.maxHp) * 100, CHERRY.main),
        ],
        { spacing: "sm" }
      ),
      keyValue("弱點", WEAKNESS[weakness] ?? weakness),
      keyValue("招式", `${MOVE[move] ?? move} 打 ${String(slot + 1)} 號位`),
      ...board("今日傷害", damage, whole),
      ...board("今日解題", puzzle, score => score.toFixed(1)),
    ],
    actions: [primaryButton("去出刀", openUri("去出刀", liffUri), "swords")],
  });
}

/** `#世界王` between events, with the next one once it has been announced. */
export function generateRaidClosed({
  upcoming,
  liffUri,
}: {
  upcoming: { name: string; bossName: string; startDate: string } | null;
  liffUri: string;
}): FlexNode {
  return card({
    size: "kilo",
    title: "世界王",
    body: [
      { type: "image", url: flexAsset("miyakoSleep.png"), size: "120px", aspectRatio: "1:1" },
      heading(upcoming ? upcoming.name : "世界王休息中", { align: "center", wrap: true }),
      ...(upcoming
        ? [
            note(
              `${upcoming.startDate.slice(5).replace("-", "/")} 開打，大王是${upcoming.bossName}`,
              {
                align: "center",
              }
            ),
          ]
        : []),
    ],
    actions: [secondaryButton("打開世界王", openUri("打開世界王", liffUri))],
  });
}
