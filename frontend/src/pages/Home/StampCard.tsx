import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import type { ApiData } from "@/hooks/useApiData";
import type { SigninMonth } from "@/types/api";
import ArtSlot from "@/components/ArtSlot";
import Stamp from "@/components/Stamp";
import { monthCells, STAMP_LABEL } from "@/lib/stamps";

// 首頁的本月集點卡：只顯示狀態，簽到入口在群組、補簽去簽到頁。
export default function StampCard({ signins }: { signins: ApiData<SigninMonth> }) {
  if (signins.loading) return <Skeleton className="h-72 rounded-[20px]" />;
  if (!signins.data)
    return <LoadError message="集點卡載入失敗，請稍後再試。" onRetry={signins.reload} />;

  const d = signins.data;
  const cells = monthCells(d);
  const signedToday = d.entries.some(e => e.date === d.today);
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
          <Stamp
            key={c.day}
            day={c.day}
            status={c.status}
            fresh={c.date === d.today && signedToday}
            aria-label={`${c.day} 日${STAMP_LABEL[c.status] ? `，${STAMP_LABEL[c.status]}` : ""}`}
          />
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
