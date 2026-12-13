import { useEffect } from "react";
import { Link, useParams } from "react-router";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import type { SponsorPlayerSummary } from "@/types/api";
import { frame, LedgerRow, Money, PlayerAvatar } from "./parts";
import { BASE, get, playerName } from "./format";

// 一位玩家的贊助：累計金額＋每一筆（含序號兌換狀況）。
export default function SponsorshipPlayer() {
  const { id } = useParams();
  const summary = useApiData(() => get<SponsorPlayerSummary>(`/players/${id}/summary`), true, [id]);
  const d = summary.data;
  const name = d ? (d.player ? playerName(d.player) : `玩家 #${d.userId}`) : "";

  useEffect(() => {
    if (name) document.title = `${name}的贊助`;
  }, [name]);

  if (summary.loading) return <Skeleton className="mx-auto h-80 max-w-xl rounded-[20px]" />;
  if (!d) {
    return (
      <div className="mx-auto grid max-w-xl gap-3">
        <LoadError message="這位玩家的紀錄載入失敗。" onRetry={summary.reload} />
        <Button variant="ghost" asChild className="justify-self-start">
          <Link to={BASE}>回帳本</Link>
        </Button>
      </div>
    );
  }

  const coupons = d.sponsorships.flatMap(s => s.coupons);
  const used = coupons.filter(c => c.status === 1).length;

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <header className="flex items-center gap-3">
        <PlayerAvatar
          player={d.player ?? { id: d.userId, displayName: null, pictureUrl: null }}
          className="size-14"
        />
        <div className="min-w-0">
          <h1 className="truncate font-heading text-2xl font-black">{name}</h1>
          <p className="text-sm text-muted-foreground tabular-nums">#{d.userId}</p>
        </div>
      </header>

      <section
        aria-label="累計"
        className={cn(frame, "flex flex-wrap items-end gap-x-6 gap-y-2 p-4")}
      >
        <div>
          <p className="text-sm text-muted-foreground">累計</p>
          <Money value={d.totalAmount} className="text-4xl" />
        </div>
        <dl className="flex gap-6 pb-1 text-sm">
          <div>
            <dt className="text-muted-foreground">筆數</dt>
            <dd className="font-heading text-lg font-black tabular-nums">
              {d.sponsorships.length}
            </dd>
          </div>
          {coupons.length > 0 && (
            <div>
              <dt className="text-muted-foreground">序號兌換</dt>
              <dd className="font-heading text-lg font-black tabular-nums">
                {used} / {coupons.length}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {d.sponsorships.length === 0 ? (
        <p className={cn(frame, "px-4 py-10 text-center text-muted-foreground")}>
          還沒有綁在這位玩家名下的紀錄。
        </p>
      ) : (
        <ul className={cn(frame, "divide-y divide-dashed divide-caramel-soft overflow-hidden")}>
          {d.sponsorships.map(s => (
            <li key={s.id}>
              <LedgerRow s={s} showPlayer={false} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
