import { Fragment } from "react";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { WorldBossLeaderboard } from "@/types/api";
import { fmt, rankLabel, tierOf } from "./meta";

// 本季排名：名次直接分進獎勵段，每段開頭寫這段拿什麼。
export default function Ranking({
  data,
  loading,
  failed,
  onRetry,
  myId,
  myRank,
  myScore,
}: {
  data: WorldBossLeaderboard | null;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  myId: string | null;
  myRank: number | null;
  myScore: string | null;
}) {
  const rows = data?.rows ?? [];
  const tiers = data?.tiers ?? [];
  const meOnBoard = rows.some(r => r.user_id === myId);
  return (
    <section aria-labelledby="wb-rank-h" className="grid gap-3">
      <h2 id="wb-rank-h" className="font-heading text-lg font-black text-custard">
        排名
      </h2>
      {loading && <Skeleton className="h-72 rounded-[20px] bg-stage-foreground/10" />}
      {failed && <LoadError onRetry={onRetry} />}
      {data && rows.length === 0 && (
        <p className="text-sm text-stage-foreground/75">這季還沒有人出手。</p>
      )}
      {rows.length > 0 && (
        <ol className="rounded-[20px] bg-background px-3 py-1 text-foreground">
          {rows.map((r, i) => {
            const tier = tierOf(tiers, r.ranking);
            const prevTier = i > 0 ? tierOf(tiers, rows[i - 1].ranking) : null;
            const mine = r.user_id === myId;
            return (
              <Fragment key={r.user_id}>
                {tier && tier !== prevTier && (
                  <li
                    aria-hidden="true"
                    className="-mx-3 flex items-center justify-between gap-2 bg-muted px-3 py-1.5 text-xs first:mt-[-0.25rem] first:rounded-t-[20px]"
                  >
                    <span className="font-heading font-bold">{rankLabel(tier)}</span>
                    <span className="font-heading font-bold text-currency">
                      ◆{tier.stone}
                      {tier.titleName && `＋「${tier.titleName}」`}
                    </span>
                  </li>
                )}
                <li
                  aria-current={mine ? "true" : undefined}
                  className={cn(
                    "-mx-3 grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 border-b-2 border-dashed border-caramel-soft px-3 py-2 text-sm last:border-0",
                    mine && "bg-slot"
                  )}
                >
                  <span
                    className={cn(
                      "font-heading font-black tabular-nums",
                      r.ranking <= 3 ? "text-cherry" : "text-muted-foreground",
                      mine && "text-foreground"
                    )}
                  >
                    {r.ranking}
                  </span>
                  <span className={cn("truncate", mine && "font-bold")}>
                    {r.display_name ?? "冒險者"}
                    {mine && <span className="ml-1 text-xs">（你）</span>}
                  </span>
                  <span className="font-heading font-bold tabular-nums">{fmt(r.total_score)}</span>
                </li>
              </Fragment>
            );
          })}
          {!meOnBoard && myRank !== null && myScore && (
            <li
              aria-current="true"
              className="-mx-3 mt-1 grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 rounded-b-[20px] border-t-2 border-caramel bg-slot px-3 py-2 text-sm"
            >
              <span className="font-heading font-black tabular-nums">{myRank}</span>
              <span className="font-bold">你</span>
              <span className="font-heading font-bold tabular-nums">{fmt(myScore)}</span>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
