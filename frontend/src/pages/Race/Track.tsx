import { ChevronRightIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import type { RaceRunner, RaceStatus } from "@/types/api";
import Avatar from "./Avatar";
import { payoutRate, rateLabel, standings, stones } from "./meta";

// 賽道：一條跑道一位角色。下注期間每條跑道就是下注鈕；開跑後頭像往終點線移動。
export default function Track({
  runners,
  trackLength,
  status,
  winnerId,
  pool,
  feeRate,
  mine,
  onBet,
}: {
  runners: RaceRunner[];
  trackLength: number;
  status: RaceStatus;
  winnerId: number | null;
  pool: { by: Map<number, number>; total: number };
  feeRate: number;
  /** 我在每位角色身上押了多少 */
  mine: Map<number, number>;
  /** 有值才能點跑道下注 */
  onBet?: (r: RaceRunner) => void;
}) {
  const rank = new Map(standings(runners, winnerId).map((r, i) => [r.id, i + 1]));
  return (
    <ol
      aria-label="賽道"
      className="relative grid gap-1 rounded-[20px] border-2 border-custard/50 bg-stage-foreground/5 p-2"
    >
      {runners.map(r => {
        const p = Math.min(r.position / trackLength, 1);
        const rate = payoutRate(pool.total, pool.by.get(r.id) ?? 0, feeRate);
        const stake = mine.get(r.id) ?? 0;
        const place = rank.get(r.id)!;
        const won = r.id === winnerId;
        const label =
          status === "betting"
            ? `${r.character_name}，${rate ? `賠率 ${rateLabel(rate)}` : "還沒人押"}${stake ? `，你押了 ${stake} 顆` : ""}`
            : `${r.character_name}，第 ${place} 名，跑了 ${r.position} 格`;
        const body = (
          <>
            <span className="w-4 shrink-0 text-center font-heading text-sm font-black text-stage-foreground/60 tabular-nums">
              {r.lane}
            </span>
            <span className="min-w-0 flex-1">
              <span className="relative block h-11" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-stage-foreground/15" />
                <span className="absolute inset-y-0.5 right-0 w-2 rounded-sm bg-[repeating-conic-gradient(var(--color-stage-foreground)_0_25%,transparent_0_50%)] bg-size-[8px_8px] opacity-60" />
                {/* 位移用 transform：內層與「跑道減一顆頭像」同寬，平移 p × 自身寬度 */}
                <span className="absolute inset-y-0 right-11 left-0">
                  <span
                    style={{ "--p": p } as CSSProperties}
                    className="absolute inset-0 translate-x-[calc(var(--p)*100%)] transition-transform duration-700 ease-out motion-reduce:transition-none"
                  >
                    <Avatar
                      src={r.avatar_url}
                      name={r.character_name}
                      className={cn(
                        "size-11 border-2",
                        won ? "border-cherry" : "border-custard",
                        r.status === "stunned" && "opacity-60"
                      )}
                    />
                  </span>
                </span>
              </span>
              <span className="flex min-h-6 items-center gap-2 text-sm">
                <b className="min-w-0 truncate font-heading">{r.character_name}</b>
                {r.status === "stunned" && status === "running" && (
                  <span className="shrink-0 text-xs text-stage-foreground/70">被絆住</span>
                )}
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  {stake > 0 && (
                    <span className="rounded-full bg-cherry px-2 text-xs leading-5 font-bold text-primary-foreground tabular-nums">
                      我押 {stones(stake)}
                    </span>
                  )}
                  {status === "betting" ? (
                    <span
                      className={cn(
                        "font-heading font-black tabular-nums",
                        rate ? "text-custard" : "text-xs font-normal text-stage-foreground/60"
                      )}
                    >
                      {rate ? rateLabel(rate) : "還沒人押"}
                    </span>
                  ) : won ? (
                    <span className="-rotate-6 rounded-full border-2 border-cherry px-1.5 font-heading text-xs leading-4 font-black text-cherry">
                      冠軍
                    </span>
                  ) : (
                    <span className="font-heading text-xs font-bold text-stage-foreground/70 tabular-nums">
                      第 {place} 名
                    </span>
                  )}
                  {onBet && <ChevronRightIcon className="size-4 text-custard" aria-hidden="true" />}
                </span>
              </span>
            </span>
          </>
        );
        return (
          <li key={r.id}>
            {onBet ? (
              <button
                type="button"
                aria-label={`押 ${label}`}
                onClick={() => onBet(r)}
                className="flex w-full items-center gap-2 rounded-xl px-1.5 py-1 text-left outline-none hover:bg-stage-foreground/8 focus-visible:ring-3 focus-visible:ring-cherry active:bg-stage-foreground/12"
              >
                {body}
              </button>
            ) : (
              <div aria-label={label} role="group" className="flex items-center gap-2 px-1.5 py-1">
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
