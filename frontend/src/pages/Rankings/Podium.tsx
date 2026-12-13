import { useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { isMine, type Mine, type Row } from "./boards";

// 頭像：有照片用照片，沒有（或載不到）就用名字第一個字，底色是玩家身分色
export function Face({
  src,
  name,
  className,
  lazy = false,
}: {
  src: string | null;
  name: string;
  className?: string;
  lazy?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full bg-miyako font-heading font-black text-on-miyako",
        className
      )}
    >
      {src && !broken ? (
        <img
          src={src}
          alt=""
          loading={lazy ? "lazy" : undefined}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      ) : (
        (Array.from(name.trim())[0] ?? "?")
      )}
    </span>
  );
}

const MEDAL_RING = ["border-medal-1", "border-medal-2", "border-medal-3"];
// 布丁台：第一名最高，左二右三
const STAND = [
  { order: "order-2", h: "h-24", face: "size-16" },
  { order: "order-1", h: "h-16", face: "size-13" },
  { order: "order-3", h: "h-11", face: "size-13" },
];

function YouTag() {
  return (
    <span className="rounded-full bg-cherry px-1.5 font-heading text-xs leading-5 font-bold text-primary-foreground">
      你
    </span>
  );
}

// 前三名站在布丁頒獎台上；換榜時台子從底部長出來
export function Podium({ rows, mine }: { rows: Row[]; mine: Mine | null }) {
  return (
    <ol aria-label="前三名" className="grid grid-cols-3 items-end gap-2 px-1">
      {rows.slice(0, 3).map((r, i) => {
        const s = STAND[i];
        const me = isMine(r, mine);
        return (
          <li key={`${r.rank}-${r.name}`} className={cn("grid justify-items-center", s.order)}>
            <span className="relative">
              <Face
                src={r.pictureUrl}
                name={r.name}
                className={cn(
                  "border-4 text-xl",
                  MEDAL_RING[r.rank - 1] ?? "border-caramel-soft",
                  s.face
                )}
              />
              {me && (
                <span className="absolute -right-1 -bottom-1">
                  <YouTag />
                </span>
              )}
            </span>
            <span className="mt-1.5 w-full truncate text-center text-sm font-bold">{r.name}</span>
            <span className="font-heading text-sm font-black text-muted-foreground tabular-nums">
              {r.value}
            </span>
            {r.sub && (
              <span className="w-full truncate text-center text-xs text-muted-foreground">
                {r.sub}
              </span>
            )}
            <motion.span
              aria-hidden="true"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.45, delay: 0.08 * (2 - i), ease: [0.16, 1, 0.3, 1] }}
              style={{ originY: 1 }}
              className={cn(
                "mt-2 grid w-full place-items-center rounded-t-[1.25rem] border-2 border-b-0 border-caramel bg-custard pt-2 font-heading text-2xl font-black text-on-custard",
                "bg-[linear-gradient(var(--color-stage)_0_0.6rem,transparent_0.6rem)]",
                s.h
              )}
            >
              {r.rank}
            </motion.span>
            <span className="sr-only">第 {r.rank} 名</span>
          </li>
        );
      })}
    </ol>
  );
}

// 第四名以後：一列一人，是我的那列點亮
export function RankList({ rows, mine }: { rows: Row[]; mine: Mine | null }) {
  return (
    <ol start={4} className="border-t-2 border-caramel px-3">
      {rows.map(r => {
        const me = isMine(r, mine);
        return (
          <li
            key={`${r.rank}-${r.name}`}
            aria-current={me ? "true" : undefined}
            className={cn(
              "-mx-3 grid min-h-14 grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-dashed border-caramel-soft px-3 py-2 last:border-0",
              me && "bg-slot"
            )}
          >
            <span className="text-center font-heading font-black text-muted-foreground tabular-nums">
              {r.rank}
            </span>
            <Face src={r.pictureUrl} name={r.name} lazy className="size-9 text-sm" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-bold">{r.name}</span>
                {me && <YouTag />}
              </span>
              {r.sub && (
                <span className="block truncate text-xs text-muted-foreground">{r.sub}</span>
              )}
            </span>
            <span className="font-heading font-black tabular-nums">{r.value}</span>
          </li>
        );
      })}
    </ol>
  );
}
