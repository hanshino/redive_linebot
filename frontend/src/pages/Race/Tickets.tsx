import { cn } from "@/lib/utils";
import { type RaceTicket, stones } from "./meta";

const picksText = (t: RaceTicket) => t.picks.map(p => `${p.name} ${stones(p.amount)}`).join("、");

/** 一句話講完這一屆我押了什麼、結果如何 */
export function TicketLine({ t }: { t: RaceTicket }) {
  return (
    <>
      押了 {picksText(t)}，
      {
        {
          pending: "等開獎",
          won: (
            <b className="font-heading text-cherry tabular-nums">押中了，拿回 {stones(t.back)}</b>
          ),
          refund: `沒人押中冠軍，${stones(t.back)} 退回`,
          lost: "沒押中",
        }[t.outcome]
      }
    </>
  );
}

// 我的下注：一屆一列，點了看那一屆的結果
export default function Tickets({
  items,
  onOpen,
}: {
  items: RaceTicket[];
  onOpen: (raceId: number) => void;
}) {
  return (
    <ol className="rounded-2xl bg-background px-3 text-foreground">
      {items.map(t => (
        <li key={t.raceId} className="border-b-2 border-dashed border-caramel-soft last:border-0">
          <button
            type="button"
            onClick={() => onOpen(t.raceId)}
            className="grid min-h-12 w-full grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-cherry"
          >
            <span className="font-heading font-black text-muted-foreground tabular-nums">
              第 {t.raceId} 屆
            </span>
            <span className="min-w-0 truncate">{picksText(t)}</span>
            <span
              className={cn(
                "text-right font-heading font-black tabular-nums",
                t.outcome === "won" ? "text-cherry" : "text-muted-foreground"
              )}
            >
              {
                {
                  pending: "等開獎",
                  won: `${t.back >= t.staked ? "+" : ""}${(t.back - t.staked).toLocaleString()}`,
                  refund: "退回",
                  lost: `-${t.staked.toLocaleString()}`,
                }[t.outcome]
              }
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
