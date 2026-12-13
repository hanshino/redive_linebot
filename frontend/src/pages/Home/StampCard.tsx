import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import { cn } from "@/lib/utils";
import type { CSSProperties } from "react";
import type { ApiData } from "@/hooks/useApiData";
import type { SigninMonth } from "@/types/api";
import ArtSlot from "@/components/ArtSlot";

// 本月集點卡：群組裡 #抽 會簽到（紅「布」章），補簽蓋焦糖「補」章。
// 簽到的唯一入口在群組，這張卡只顯示狀態；補簽去簽到頁。
const pad = (n: number) => String(n).padStart(2, "0");
const tilt = (day: number) => ((day * 37) % 25) - 12; // 每格固定歪斜，像手蓋的但重繪不跳
type Status = "signed" | "makeup" | "today" | "missed" | "future";
const LABEL: Record<Status, string> = {
  signed: "已簽到",
  makeup: "已補簽",
  today: "今天，還沒簽到",
  missed: "沒簽到",
  future: "",
};

function Cell({ day, status, fresh }: { day: number; status: Status; fresh: boolean }) {
  const stamped = status === "signed" || status === "makeup";
  return (
    <li
      aria-label={`${day} 日${LABEL[status] ? `，${LABEL[status]}` : ""}`}
      style={
        stamped
          ? ({
              "--stamp-rot": `${tilt(day)}deg`,
              transform: `rotate(${tilt(day)}deg)`,
            } as CSSProperties)
          : undefined
      }
      className={cn(
        "grid aspect-square place-items-center rounded-full border-2 font-heading",
        stamped && "text-[clamp(0.8rem,3.6vw,1rem)] font-black",
        status === "signed" && "border-cherry text-cherry",
        status === "makeup" && "border-currency text-currency",
        status === "today" && "border-dashed border-caramel bg-slot text-xs font-bold",
        status === "missed" && "border-stamp-faded text-xs text-muted-foreground",
        status === "future" && "border-caramel-soft text-xs text-muted-foreground",
        fresh && "motion-safe:animate-stamp"
      )}
    >
      {stamped ? (status === "makeup" ? "補" : "布") : day}
    </li>
  );
}

export default function StampCard({ signins }: { signins: ApiData<SigninMonth> }) {
  if (signins.loading) return <Skeleton className="h-72 rounded-[20px]" />;
  if (!signins.data)
    return <LoadError message="集點卡載入失敗，請稍後再試。" onRetry={signins.reload} />;

  const d = signins.data;
  const bySource = new Map((d.entries || []).map(e => [e.date, e.source]));
  const cells = Array.from({ length: d.daysInMonth }, (_, i) => {
    const day = i + 1;
    const date = `${d.month}-${pad(day)}`;
    const source = bySource.get(date);
    let status: Status = "future";
    if (source) status = source === "makeup" ? "makeup" : "signed";
    else if (date === d.today) status = "today";
    else if (date < d.today) status = "missed";
    return { day, status, isToday: date === d.today };
  });
  const signedToday = bySource.has(d.today);
  const missed = cells.filter(c => c.status === "missed").length;

  return (
    <section
      aria-labelledby="stamp-heading"
      className="rounded-[20px] border-2 border-caramel bg-card p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ArtSlot name="shopkeeper" label={false} className="w-14 rounded-2xl" />
          <h2 id="stamp-heading" className="text-xl font-bold">
            {Number(d.month.slice(5, 7))}月集點卡
          </h2>
        </div>
        <p className="text-sm">連續 {Number(d.stats?.streak) || 0} 天</p>
      </div>
      {/* 不對齊星期：8 欄整格排，31 天剛好 4 列，首屏留得下菜單。 */}
      <ol className="grid grid-cols-8 gap-1.5">
        {cells.map(c => (
          <Cell key={c.day} day={c.day} status={c.status} fresh={c.isToday && signedToday} />
        ))}
      </ol>
      {!signedToday && (
        <p className="mt-3 rounded-xl border-2 border-dashed border-caramel bg-slot px-3 py-2.5 font-heading font-bold">
          到群組輸入 <span className="font-black text-cherry">#抽</span> 蓋今天的章
        </p>
      )}
      {missed > 0 && (
        // 今天還沒簽時，主角是上面的提示；補簽退一階。
        <Button asChild variant={signedToday ? "default" : "outline"} className="mt-3 w-full">
          <Link to="/signin">補簽 {missed} 天</Link>
        </Button>
      )}
    </section>
  );
}
