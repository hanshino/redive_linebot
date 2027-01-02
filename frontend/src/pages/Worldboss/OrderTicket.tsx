import type { CSSProperties } from "react";
import ArtSlot from "@/components/ArtSlot";
import { Button } from "@/components/ui/button";
import { WEEKDAYS, weekdayOf } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { RaidPlayerDay, RaidToday } from "@/types/api";
import { MOVE, WEAKNESS, whole } from "./meta";

const TILT = [-9, 6, -4];
const DASH = "border-t-2 border-dashed border-caramel-soft";

// 今日點單：上半是今天的題目，下緣三格集點，一刀蓋一個章。
export default function OrderTicket({
  today,
  me,
  fresh,
  onPlan,
  onRecommend,
}: {
  today: RaidToday;
  me: RaidPlayerDay;
  /** 剛蓋上的是第幾刀，只有那格播蓋章動畫 */
  fresh: number | null;
  onPlan: () => void;
  onRecommend: () => void;
}) {
  const { puzzle, date } = today;
  const [, month, day] = date.split("-").map(Number);
  const made = me.strikes.length;
  const points = me.strikes.reduce((sum, s) => sum + s.points, 0);
  const damage = me.strikes.reduce((sum, s) => sum + s.damage, 0);

  return (
    <article
      aria-label="今日點單"
      className="relative rounded-b-sm bg-card px-4 pt-3.5 pb-4 text-card-foreground shadow-slip before:absolute before:inset-x-0 before:-top-2.5 before:h-2.5 before:bg-[radial-gradient(circle_at_7px_0,transparent_6px,var(--card)_6.5px)] before:bg-size-[14px_10px] before:bg-repeat-x"
    >
      <header className="flex items-baseline justify-between">
        <h2 className="text-sm text-muted-foreground">今日點單</h2>
        <span className="font-heading text-2xl font-black">
          {month}/{day}（{WEEKDAYS[weekdayOf(date)]}）
        </span>
      </header>
      <hr className={cn("my-2", DASH)} />
      <dl>
        <div className="flex min-h-10 items-center justify-between gap-3">
          <dt className="text-muted-foreground">弱點</dt>
          <dd className="font-heading text-xl font-black">{WEAKNESS[puzzle.weakness]} +70%</dd>
        </div>
        <div className="flex min-h-10 items-center gap-3">
          <dt className="text-muted-foreground">招式</dt>
          <dd className="flex flex-1 items-center justify-end gap-3">
            <span aria-hidden="true" className="flex gap-1.5">
              {[0, 1, 2].map(slot => (
                <span
                  key={slot}
                  className={cn(
                    "grid size-6.5 place-items-center rounded-full border-2 font-heading text-xs font-bold",
                    slot === puzzle.slot
                      ? "border-cherry bg-cherry text-card"
                      : "border-caramel-soft text-muted-foreground"
                  )}
                >
                  {slot + 1}
                </span>
              ))}
            </span>
            <span className="font-heading text-xl font-black">
              {MOVE[puzzle.move]} {puzzle.slot + 1} 號位
            </span>
          </dd>
        </div>
      </dl>
      <div
        aria-hidden="true"
        className={cn(
          "relative -mx-4 mt-3 mb-3.5 before:absolute before:-top-2.5 before:left-0 before:h-4.5 before:w-2.25 before:rounded-r-full before:bg-stage after:absolute after:-top-2.5 after:right-0 after:h-4.5 after:w-2.25 after:rounded-l-full after:bg-stage",
          DASH
        )}
      />
      <ol className="grid grid-cols-3 gap-2 text-center">
        {TILT.map((tilt, n) => {
          const strike = me.strikes[n];
          return (
            <li key={n} className="grid justify-items-center gap-1 text-sm font-bold">
              <span
                style={
                  strike
                    ? ({
                        "--stamp-rot": `${tilt}deg`,
                        transform: `rotate(${tilt}deg)`,
                      } as CSSProperties)
                    : undefined
                }
                className={cn(
                  "grid size-19 place-items-center rounded-full border-2 font-heading text-[15px]",
                  strike && "border-[3px] border-cherry text-3xl font-black text-cherry",
                  !strike && n === made && "border-dashed border-caramel bg-slot",
                  !strike && n !== made && "border-caramel-soft text-muted-foreground",
                  fresh === n + 1 && "motion-safe:animate-stamp motion-reduce:animate-stamp-fade"
                )}
              >
                {strike ? <span aria-hidden="true">布</span> : `第 ${n + 1} 刀`}
                {strike && <span className="sr-only">第 {n + 1} 刀</span>}
              </span>
              {made > 0 && (
                <span className="min-h-5 tabular-nums">{strike ? whole(strike.damage) : ""}</span>
              )}
            </li>
          );
        })}
      </ol>
      {made >= TILT.length ? (
        <>
          <hr className={cn("mt-3.5 mb-2", DASH)} />
          <div className="relative grid grid-cols-[116px_1fr] items-center gap-2">
            <ArtSlot name="miyakoCheer" label={false} className="w-full" />
            <div>
              <p className="text-sm text-muted-foreground">解題分數</p>
              <p className="font-heading text-[44px] leading-tight font-black tabular-nums">
                {points.toFixed(1)}
              </p>
              <p className="text-sm text-muted-foreground tabular-nums">總傷害 {whole(damage)}</p>
            </div>
            <span
              style={{ "--stamp-rot": "-14deg", transform: "rotate(-14deg)" } as CSSProperties}
              className={cn(
                "absolute top-0 -right-0.5 grid size-18 place-items-center rounded-full border-4 border-cherry font-heading text-xl font-black text-cherry",
                fresh !== null &&
                  "[animation-delay:500ms] motion-safe:animate-stamp motion-reduce:animate-stamp-fade"
              )}
            >
              完售
            </span>
          </div>
        </>
      ) : (
        <div className="mt-4 grid grid-cols-[1fr_1.35fr] gap-2.5">
          <Button variant="outline" size="lg" className="px-3" onClick={onRecommend}>
            一鍵推薦
          </Button>
          <Button size="lg" className="px-3" onClick={onPlan}>
            排第 {made + 1} 刀
          </Button>
        </div>
      )}
    </article>
  );
}
