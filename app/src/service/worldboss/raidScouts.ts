import type { Puzzle } from "./raidRules";

// 小王：弱點與招式的 9 種搭配各一隻，看到牠就認得出今天的題目。
// 圖在 frontend/public/art/raid/<弱點>-<招式>.webp。
const NAMES: Readonly<Record<Puzzle["weakness"], Readonly<Record<Puzzle["move"], string>>>> = {
  magic: { smash: "石臼大叔", shield: "鐵鍋龜", charge: "壓力鍋魔人" },
  physical: { smash: "擀麵棍幽靈", shield: "糖殼史萊姆", charge: "汽水瓶妖精" },
  front: { smash: "砧板巨人", shield: "鍋蓋騎士", charge: "烤箱小龍" },
};

export function scoutOf({ weakness, move }: Puzzle): { name: string; image: string } {
  return { name: NAMES[weakness][move], image: `/art/raid/${weakness}-${move}.webp` };
}
