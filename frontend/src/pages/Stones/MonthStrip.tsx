import { useLayoutEffect, useRef } from "react";
import { signedStones, stones } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { StoneMonth } from "@/types/api";
import { monthLabel } from "./format";

// 一個月一根柱子，高度是月底餘額；點柱子就翻到那個月。最新的在右邊。
export default function MonthStrip({
  months,
  value,
  onChange,
}: {
  months: StoneMonth[];
  value: string;
  onChange: (month: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const top = Math.max(1, ...months.map(m => m.balance));

  // 換月份時把那根柱子捲進視窗；只捲這一條，不動整頁
  useLayoutEffect(() => {
    const box = scroller.current;
    const bar = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !bar) return;
    const left = bar.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + bar.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollLeft = left - box.clientWidth / 2;
  }, [value]);

  return (
    <div ref={scroller} role="group" aria-label="選擇月份" className="overflow-x-auto pb-1">
      <div className="flex w-max min-w-full justify-end">
        {months.map((m, i) => {
          const [year, month] = m.month.split("-");
          const on = m.month === value;
          const summary = `${monthLabel(m.month)}，月底餘額 ${stones(m.balance)}，存入 ${signedStones(m.income)}，支出 ${signedStones(-m.spent)}`;
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={on}
              aria-label={summary}
              title={summary}
              onClick={() => onChange(m.month)}
              className={cn(
                "group grid w-11 shrink-0 justify-items-center gap-1 rounded-xl py-1.5 outline-none transition-colors hover:bg-slot focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                on && "bg-slot"
              )}
            >
              <span className="flex h-24 w-full items-end justify-center border-b-2 border-caramel-soft">
                <span
                  className={cn("w-5 rounded-t-[4px]", on ? "bg-currency" : "bg-custard")}
                  style={{ height: `${Math.max(m.balance > 0 ? 3 : 0, (m.balance / top) * 100)}%` }}
                />
              </span>
              <span
                className={cn(
                  "text-xs whitespace-nowrap tabular-nums",
                  on ? "font-bold" : "text-muted-foreground"
                )}
              >
                {Number(month)}月
              </span>
              <span className="h-4 text-xs font-bold tabular-nums">
                {(i === 0 || month === "01") && year}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
