import { Link } from "react-router";
import { motion } from "motion/react";
import ArtSlot from "@/components/ArtSlot";
import { cn } from "@/lib/utils";
import type { ArtName } from "@/art";

// 菜單：每格一張插圖。對戰功能（猜拳、世界王、賽馬）是深焦糖舞台格。
// 永遠 3 欄整格排，9 格剛好 3 列。
const tiles: { label: string; to: string; art: ArtName; stage?: boolean }[] = [
  { label: "猜拳", to: "/janken", art: "janken", stage: true },
  { label: "世界王", to: "/worldboss", art: "worldboss", stage: true },
  { label: "賽馬", to: "/race", art: "race", stage: true },
  { label: "轉蛋商店", to: "/gacha/exchange", art: "gacha" },
  { label: "背包", to: "/bag", art: "bag" },
  { label: "成就", to: "/achievements", art: "achievements" },
  { label: "轉生", to: "/prestige", art: "prestige" },
  { label: "交易市場", to: "/trade/market", art: "market" },
  { label: "使用手冊", to: "/panel/manual", art: "manual" },
];

const MotionLink = motion.create(Link);

export default function MenuBoard() {
  return (
    <nav aria-labelledby="menu-heading">
      <h2 id="menu-heading" className="mb-2.5 text-xl font-bold">
        菜單
      </h2>
      <ul className="grid grid-cols-3 gap-2 md:gap-3">
        {tiles.map(t => (
          <li key={t.to}>
            <MotionLink
              to={t.to}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className={cn(
                "block overflow-hidden rounded-[18px] border-2",
                t.stage ? "border-custard bg-stage text-stage-foreground" : "border-caramel bg-card"
              )}
            >
              <ArtSlot
                name={t.art}
                label={false}
                dark={t.stage}
                fluid
                className="aspect-[4/3] w-full rounded-none border-0"
              />
              <span className="block px-2 py-2 text-center font-heading text-sm font-bold">
                {t.label}
              </span>
            </MotionLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
