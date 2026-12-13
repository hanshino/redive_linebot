import { useEffect, useRef, useState } from "react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import { Face } from "@/pages/Rankings/Podium";
import type { BattleSignRow } from "@/types/api";
import { frame, get } from "./shared";

// 戰隊（管理員）：每天誰出完三刀。上面一排是這個月每一天的完成度，點一天看名單。
// 資料來自群組裡的 .done 回報；遊戲日凌晨 5 點換日。

/** 台北時間、凌晨 5 點換日的「今天」 */
function gameToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(Date.now() - 5 * 3600_000));
  const n = (t: string) => Number(parts.find(p => p.type === t)?.value);
  return { year: n("year"), month: n("month"), day: n("day") };
}

const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

export default function Battle({ groupId }: { groupId: string }) {
  const [today] = useState(gameToday);
  const months = [
    { year: today.year, month: today.month },
    today.month === 1
      ? { year: today.year - 1, month: 12 }
      : { year: today.year, month: today.month - 1 },
  ];
  const [mKey, setMKey] = useState("0");
  const m = months[Number(mKey)];
  const isNow = mKey === "0";
  const lastDay = isNow ? today.day : daysIn(m.year, m.month);
  const [picked, setPicked] = useState<number | null>(null);
  const day = Math.min(picked ?? lastDay, lastDay);

  const ym = `${m.year}${String(m.month).padStart(2, "0")}`;
  const signs = useApiData(
    () => get<BattleSignRow[]>(`/api/guilds/${groupId}/battle-signs/months/${ym}`),
    true,
    [groupId, ym]
  );
  const rows = Array.isArray(signs.data) ? signs.data : null;

  return (
    <section
      aria-labelledby="battle-h"
      className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="battle-h" className="font-heading text-lg font-black">
          三刀回報
        </h2>
        <FilterChips
          label="月份"
          wrap
          value={mKey}
          onChange={k => {
            setMKey(k);
            setPicked(null);
          }}
          chips={months.map((x, i) => ({ key: String(i), label: `${x.month} 月` }))}
        />
      </div>

      {signs.loading && <Skeleton className="h-80 rounded-[1.25rem]" />}
      {signs.error && <LoadError message="回報紀錄載入失敗。" onRetry={signs.reload} />}
      {rows && rows.length === 0 && (
        <p className="rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          群組裡還沒有成員資料
        </p>
      )}
      {rows && rows.length > 0 && (
        <Board rows={rows} lastDay={lastDay} day={day} onPick={setPicked} month={m.month} />
      )}
    </section>
  );
}

function Board({
  rows,
  lastDay,
  day,
  onPick,
  month,
}: {
  rows: BattleSignRow[];
  lastDay: number;
  day: number;
  onPick: (d: number) => void;
  month: number;
}) {
  const days = Array.from({ length: lastDay }, (_, i) => i + 1);
  const strip = useRef<HTMLDivElement>(null);
  // 選到的日子（預設今天，在最右邊）捲進畫面中間
  useEffect(() => {
    const box = strip.current;
    const btn = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && btn) box.scrollLeft = btn.offsetLeft - box.clientWidth / 2 + btn.offsetWidth / 2;
  }, [day, lastDay]);
  const doneOn = (d: number) => rows.filter(r => r.signDates.includes(d)).length;
  const anyone = rows.some(r => r.signDates.length > 0);
  const done = rows.filter(r => r.signDates.includes(day));
  const todo = rows.filter(r => !r.signDates.includes(day));

  return (
    <>
      <div className={cn(frame, "p-3")}>
        <div
          ref={strip}
          role="group"
          aria-label="選日期"
          className="relative -mx-1 overflow-x-auto px-1 pb-1"
        >
          <div className="flex w-max items-end gap-1">
            {days.map(d => {
              const n = doneOn(d);
              const on = d === day;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${month} 月 ${d} 日，${n} 人出完`}
                  onClick={() => onPick(d)}
                  className={cn(
                    "grid w-9 justify-items-center gap-1 rounded-xl py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on ? "bg-slot ring-2 ring-caramel" : "hover:bg-muted"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-12 w-3 items-end overflow-hidden rounded-full bg-caramel-soft"
                  >
                    <span
                      className={cn(
                        "block w-full rounded-full",
                        n === rows.length ? "bg-cherry" : "bg-caramel"
                      )}
                      style={{ height: `${(n / rows.length) * 100}%` }}
                    />
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "text-xs tabular-nums",
                      on ? "font-bold" : "text-muted-foreground"
                    )}
                  >
                    {d}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!anyone && (
        <p className="text-sm text-muted-foreground">
          這個月還沒有人回報。出完三刀後在群組輸入 <b className="text-cherry">.done</b>
        </p>
      )}

      <p className="font-heading text-lg font-black">
        {month} 月 {day} 日 <span className="text-cherry tabular-nums">{done.length}</span>
        <span className="text-muted-foreground"> / {rows.length} 人出完</span>
      </p>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
        <People title="還沒出完" rows={todo} lit />
        <People title="出完了" rows={done} />
      </div>
    </>
  );
}

function People({
  title,
  rows,
  lit = false,
}: {
  title: string;
  rows: BattleSignRow[];
  lit?: boolean;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "rounded-[1.25rem] border-2 p-3",
        lit && rows.length ? "border-dashed border-caramel bg-slot" : "border-caramel-soft"
      )}
    >
      <h3 className="mb-2 font-heading text-sm font-bold">
        {title} <span className="tabular-nums text-muted-foreground">{rows.length}</span>
      </h3>
      {rows.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{lit ? "全員出完了" : "還沒有人"}</p>
      ) : (
        <ul className="grid gap-1">
          {rows.map(r => (
            <li key={r.userId} className="flex min-h-10 items-center gap-2">
              <Face
                src={r.pictureUrl ?? null}
                name={r.displayName}
                lazy
                className="size-8 text-xs"
              />
              <span className="min-w-0 flex-1 truncate">{r.displayName}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                這月 {r.signDates.length} 天
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
