import { Link } from "react-router";
import { Swords } from "lucide-react";
import type { TodayPayload } from "@/types/api";
import { cn } from "@/lib/utils";

// 焦糖櫃檯上的「我」：頭像、等級、經驗條、轉生、進行中的試煉、女神石。
interface Props {
  me: NonNullable<TodayPayload["me"]>;
  name: string;
  pictureUrl?: string;
  /** 伺服器時間（ISO），算試煉剩幾天 */
  now: string;
  className?: string;
}

export default function Counter({ me, name, pictureUrl, now, className }: Props) {
  const span = me.levelExpEnd != null ? me.levelExpEnd - me.levelExpStart : 0;
  const pct = span > 0 ? Math.min(100, ((me.exp - me.levelExpStart) / span) * 100) : 100;
  const daysLeft = me.trial
    ? Math.max(0, Math.ceil((Date.parse(me.trial.endsAt) - Date.parse(now)) / 86400000))
    : 0;

  return (
    <section aria-label="我的狀態" className={cn("text-stage-foreground", className)}>
      <div className="flex items-center gap-3">
        {pictureUrl ? (
          <img
            src={pictureUrl}
            alt=""
            className="size-16 shrink-0 rounded-2xl border-2 border-custard/60 object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-custard/60 bg-miyako font-heading text-2xl font-black text-on-miyako"
          >
            {name.slice(0, 1)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-heading text-lg font-black">{name}</span>
            <Link
              to="/stones"
              aria-label={`女神石 ${me.godStones.toLocaleString()}，看帳本`}
              className="relative shrink-0 rounded-full bg-custard/15 px-2.5 py-0.5 font-heading text-sm font-bold text-custard transition-colors outline-none before:absolute before:-inset-x-1 before:-inset-y-2.5 hover:bg-custard/25 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              ◆{me.godStones.toLocaleString()}
            </Link>
          </div>
          <p className="font-heading leading-none">
            <span className="text-3xl font-black text-custard">Lv.{me.level}</span>
            <span className="ml-1 text-sm text-stage-foreground/70">/ {me.maxLevel}</span>
            {me.prestigeCount > 0 && (
              <span className="ml-2 inline-block rounded-full border border-custard/40 px-2 py-0.5 align-middle font-sans text-xs text-custard">
                轉生 {me.prestigeCount} 次
              </span>
            )}
          </p>
          <div
            role="progressbar"
            aria-label="升級進度"
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-2 overflow-hidden rounded-full bg-stage-foreground/15"
          >
            <div className="h-full rounded-full bg-custard" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-stage-foreground/70 tabular-nums">
            {me.levelExpEnd != null
              ? `${me.exp.toLocaleString()} / ${me.levelExpEnd.toLocaleString()} XP`
              : "已達最高等級"}
          </p>
        </div>
      </div>
      {me.trial && (
        <Link
          to="/prestige"
          className="mt-3 grid gap-2 rounded-xl border border-custard/25 bg-stage-foreground/5 px-3 py-2 text-sm transition-colors hover:bg-stage-foreground/10 active:bg-stage-foreground/15"
        >
          <span className="flex items-center gap-1.5">
            <Swords aria-hidden="true" className="size-4 shrink-0 text-custard" />
            <span className="min-w-0 flex-1 truncate">
              {me.trial.star} 星試煉「{me.trial.name}」
            </span>
            <span className="shrink-0 text-stage-foreground/70">剩 {daysLeft} 天</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stage-foreground/15">
              <span
                className="block h-full bg-custard"
                style={{ width: `${me.trial.progress * 100}%` }}
              />
            </span>
            <span className="shrink-0 tabular-nums">{Math.round(me.trial.progress * 100)}%</span>
          </span>
        </Link>
      )}
    </section>
  );
}
