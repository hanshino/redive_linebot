import { useState } from "react";
import type { XpDay } from "@/types/api";

// 最近 13 週的熱度格：一欄一週（週日在上），越深代表那天實得經驗越多。

const WEEKS = 13;
const LEVELS = ["bg-muted", "bg-custard/30", "bg-custard/55", "bg-custard/80", "bg-custard"];

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function HeatGrid({ days, today }: { days: XpDay[]; today: string }) {
  // 手機沒有滑鼠提示：點一格，標題旁就寫出那天的數字
  const [sel, setSel] = useState<string | null>(null);
  const byDate = new Map(days.map(d => [d.date, d.effective_exp]));
  const end = new Date(today + "T00:00:00Z");
  // 從 12 週前那週的週日開始，到今天
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - end.getUTCDay() - (WEEKS - 1) * 7);
  const cells: { date: string; exp: number | null }[] = [];
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = iso(d);
    cells.push({ date, exp: byDate.get(date) ?? null });
  }
  // 分四級用說過話那些天的四分位數，一天特別多也不會把其他天都壓淡
  const sorted = cells
    .map(c => c.exp ?? 0)
    .filter(Boolean)
    .sort((a, b) => a - b);
  const q = [0.25, 0.5, 0.75].map(p => sorted[Math.floor(p * (sorted.length - 1))] ?? 0);
  const level = (exp: number | null) => (!exp ? 0 : 1 + q.filter(v => exp > v).length);
  const weeks = Math.ceil(cells.length / 7);
  const active = cells.filter(c => c.exp).length;
  const best = cells.reduce((b, c) => ((c.exp ?? 0) > (b.exp ?? 0) ? c : b), cells[0]);

  return (
    <section aria-labelledby="heat-h" className="rounded-3xl bg-card p-4 text-card-foreground">
      <div className="flex items-baseline justify-between">
        <h2 id="heat-h" className="font-heading font-black">
          最近三個月
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {sel
            ? `${Number(sel.slice(5, 7))}/${Number(sel.slice(8))}：${(byDate.get(sel) ?? 0).toLocaleString()} XP`
            : "越深說越多，點一格看數字"}
        </span>
      </div>
      <div
        role="group"
        aria-label={`最近 ${WEEKS} 週有 ${active} 天說話，最多是 ${best?.date} 的 ${(best?.exp ?? 0).toLocaleString()} XP`}
        className="mt-3 grid max-w-80 grid-flow-col grid-rows-7 gap-[3px] lg:mx-auto"
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
      >
        {cells.map(c => (
          <button
            key={c.date}
            type="button"
            aria-label={c.exp ? `${c.date}，${c.exp.toLocaleString()} XP` : `${c.date}，沒說話`}
            aria-pressed={sel === c.date}
            onClick={() => setSel(sel === c.date ? null : c.date)}
            className={`aspect-square rounded-[3px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring ${LEVELS[level(c.exp)]} ${c.date === (sel ?? today) ? "outline-2 outline-offset-1 outline-cherry" : ""}`}
          />
        ))}
      </div>
    </section>
  );
}
