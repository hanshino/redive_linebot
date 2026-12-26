import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { dayLabel } from "@/lib/date";
import { signedStones, stones } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { StoneEntry, StoneEntryPage } from "@/types/api";
import { dayOf, timeOf } from "./format";

const fetchPage = (month: string, category: string | null, before?: string) =>
  api
    .get<StoneEntryPage>(`/api/me/stones/${month}/entries`, {
      params: { category: category ?? undefined, before },
    })
    .then(r => r.data);

function byDay(entries: StoneEntry[]) {
  const days: { day: string; entries: StoneEntry[] }[] = [];
  for (const e of entries) {
    const day = dayOf(e.at);
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(e);
    else days.push({ day, entries: [e] });
  }
  return days;
}

// 存摺內頁：一天一段，一筆一行，右邊是進出和那一筆之後的餘額。
// 換月份或分類時由外層換 key 重來。
export default function Entries({ month, category }: { month: string; category: string | null }) {
  const first = useApiData(() => fetchPage(month, category), true, []);
  const [more, setMore] = useState<StoneEntryPage[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  if (first.loading) return <Skeleton className="h-96 rounded-[20px]" />;
  if (first.error || !first.data)
    return <LoadError message="明細載入失敗。" onRetry={first.reload} />;

  const pages = [first.data, ...more];
  const entries = pages.flatMap(p => p.entries);
  const next = pages.at(-1)!.next;

  const loadMore = async () => {
    if (!next) return;
    setState("loading");
    try {
      const page = await fetchPage(month, category, next);
      setMore(m => [...m, page]);
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  if (entries.length === 0)
    return (
      <p className="rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-10 text-center text-muted-foreground">
        這個月沒有進出
      </p>
    );

  return (
    <div className="grid gap-3">
      <div className="overflow-hidden rounded-[20px] border-2 border-caramel bg-card">
        {byDay(entries).map(d => (
          <section key={d.day} aria-label={dayLabel(d.day)}>
            <h3 className="border-b border-dashed border-caramel-soft bg-muted/50 px-4 py-1.5 text-sm font-bold">
              {dayLabel(d.day)}
            </h3>
            <ul className="divide-y divide-dashed divide-caramel-soft border-b border-dashed border-caramel-soft">
              {d.entries.map(e => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0">
                    <p className="break-words">
                      {e.title}
                      {e.detail && <span className="text-muted-foreground"> {e.detail}</span>}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">{timeOf(e.at)}</p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className={cn("font-heading font-bold", e.amount > 0 && "text-currency")}>
                      {signedStones(e.amount)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="sr-only">餘額 </span>
                      {stones(e.balanceAfter)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {state === "failed" && <LoadError message="明細載入失敗。" onRetry={loadMore} />}
      {next && state !== "failed" && (
        <Button variant="outline" disabled={state === "loading"} onClick={loadMore}>
          {state === "loading" ? "載入中…" : "看更早的"}
        </Button>
      )}
    </div>
  );
}
