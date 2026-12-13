import { useState } from "react";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { dateTimeLabel } from "@/lib/date";
import { apiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { RaceDetail } from "@/types/api";
import Avatar from "./Avatar";
import { type RaceTicket, standings, stones } from "./meta";
import { TicketLine } from "./Tickets";

// 單屆結果（/race/:raceId）：冠軍、終點名次、獎池、賽況回顧。
export default function ResultSheet({
  raceId,
  onClose,
  ticket,
}: {
  raceId: string | undefined;
  onClose: () => void;
  ticket: (id: number) => RaceTicket | undefined;
}) {
  const [last, setLast] = useState(raceId);
  if (raceId && raceId !== last) setLast(raceId);
  const id = raceId ?? last;
  const [missing, setMissing] = useState<string | null>(null);

  const res = useApiData(
    () =>
      api
        .get<RaceDetail>(`/api/race/${id}`)
        .then(r => r.data)
        .catch(e => {
          if (apiError(e).status === 404) setMissing(id ?? null);
          throw e;
        }),
    !!id,
    [id]
  );
  const d = res.data;
  const winner = d?.runners.find(r => r.id === d.race.winner_runner_id);
  const mine = d && ticket(d.race.id);

  return (
    <InfoSheet
      open={!!raceId}
      onOpenChange={o => !o && onClose()}
      title={d ? `第 ${d.race.id} 屆` : "蘭德索爾盃"}
      description="這一屆的冠軍、名次與獎池"
      className="grid gap-5"
    >
      {res.loading && <Skeleton className="h-64 rounded-2xl" />}
      {res.error &&
        (missing === id ? (
          <p className="text-sm text-muted-foreground">找不到這一屆比賽。</p>
        ) : (
          <LoadError onRetry={res.reload} />
        ))}
      {d && (
        <>
          {winner ? (
            <div className="flex items-center gap-4">
              <Avatar
                src={winner.avatar_url}
                name={winner.character_name}
                className="size-18 border-3 border-cherry"
              />
              <div className="min-w-0">
                <p className="font-heading text-sm font-black text-cherry">冠軍</p>
                <p className="truncate font-heading text-2xl font-black">{winner.character_name}</p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  跑了 {d.race.round} 回合
                  {d.race.finished_at && `，${dateTimeLabel(d.race.finished_at)} 抵達`}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">這一屆還沒跑完。</p>
          )}

          {mine && (
            <p className="rounded-xl bg-slot px-3 py-2 text-sm text-foreground dark:text-foreground">
              <TicketLine t={mine} />
            </p>
          )}

          {d.settlement && d.betStats && (
            <dl className="grid grid-cols-[1fr_auto] text-sm [&>*]:border-b-2 [&>*]:border-dashed [&>*]:border-caramel-soft [&>*]:py-2">
              <dt>獎池</dt>
              <dd className="text-right font-heading font-black tabular-nums">
                {stones(d.settlement.totalPool)}
              </dd>
              <dt>押中冠軍</dt>
              <dd className="text-right font-heading font-black tabular-nums">
                {d.settlement.multiplier
                  ? `每顆拿回 ${Number(d.settlement.multiplier).toFixed(2)}`
                  : d.settlement.totalPool > 0
                    ? "沒人押中，全數退回"
                    : "—"}
              </dd>
              <dt>下注</dt>
              <dd className="text-right tabular-nums">
                {d.betStats.totalBettors} 人 {d.betStats.totalBets} 注
              </dd>
            </dl>
          )}

          <section aria-labelledby="final-h" className="grid gap-2">
            <h3 id="final-h" className="font-heading font-black">
              名次
            </h3>
            <ol>
              {standings(d.runners, d.race.winner_runner_id).map((r, i) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border-b-2 border-dashed border-caramel-soft py-2 text-sm last:border-0"
                >
                  <span
                    className={cn(
                      "w-5 text-center font-heading font-black tabular-nums",
                      i === 0 ? "text-cherry" : "text-muted-foreground"
                    )}
                  >
                    {i + 1}
                  </span>
                  <Avatar src={r.avatar_url} name={r.character_name} className="size-8" />
                  <span className="min-w-0 flex-1 truncate font-bold">{r.character_name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {r.position >= d.trackLength ? "抵達" : `差 ${d.trackLength - r.position} 格`}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {d.events.length > 0 && (
            <section aria-labelledby="replay-h" className="grid gap-2">
              <h3 id="replay-h" className="font-heading font-black">
                賽況
              </h3>
              <ol className="grid gap-1.5 text-sm">
                {d.events.map(e => (
                  <li key={e.id} className="grid grid-cols-[3.5rem_1fr] gap-2">
                    <span className="text-muted-foreground tabular-nums">第 {e.round} 回</span>
                    <span>{e.description}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </InfoSheet>
  );
}
