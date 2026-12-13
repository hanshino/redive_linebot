import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { dateTimeLabel } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { SponsorPlayerHit, Sponsorship, SponsorshipDetail } from "@/types/api";
import PlayerSearch from "./PlayerSearch";
import { CopyButton, frame, Money, PlayerLine, Slip, SlipRow } from "./parts";
import { BASE, errorMessage, get, playerName } from "./format";

const TYPE_LABEL: Record<Sponsorship["type"], string> = { new: "新贊助", history: "歷史補登" };

/** 一筆贊助的收據。登記確認、登記完成、單筆頁共用。 */
export function Receipt({
  s,
  cardName,
  number,
}: {
  s: Pick<
    Sponsorship,
    "type" | "amount" | "receivedAt" | "paymentMethod" | "externalRef" | "note" | "cardCount"
  > & { player?: Sponsorship["player"]; createdAt?: string };
  cardName?: string | null;
  /** 還沒送出就沒有編號 */
  number?: number;
}) {
  return (
    <Slip>
      <div className="flex items-center justify-between gap-2">
        <span className="font-heading text-sm font-bold text-muted-foreground tabular-nums">
          {number ? `No.${number}` : "尚未登記"}
        </span>
        <span className="rounded-full border-2 border-caramel px-2.5 font-heading text-xs leading-6 font-bold">
          {TYPE_LABEL[s.type]}
        </span>
      </div>
      <Money value={s.amount} className="mt-2 block text-4xl" />
      <dl className="mt-3 border-t-2 border-dashed border-caramel-soft pt-1">
        <SlipRow label="玩家">{playerName(s.player)}</SlipRow>
        <SlipRow label="入帳">{dateTimeLabel(s.receivedAt)}</SlipRow>
        {s.paymentMethod && <SlipRow label="付款">{s.paymentMethod}</SlipRow>}
        {s.externalRef && (
          <SlipRow label="參考號">
            <span className="font-mono text-sm">{s.externalRef}</span>
          </SlipRow>
        )}
        {s.cardCount > 0 && (
          <SlipRow label="序號">
            {cardName ?? "訂閱卡"} × {s.cardCount}
          </SlipRow>
        )}
        {s.note && (
          <SlipRow label="備註">
            <span className="whitespace-pre-wrap">{s.note}</span>
          </SlipRow>
        )}
      </dl>
      {s.createdAt && (
        <p className="mt-2 text-right text-xs text-muted-foreground">
          登記於 {dateTimeLabel(s.createdAt)}
        </p>
      )}
    </Slip>
  );
}

/** 序號清單：一次複製全部，或一張一張 */
export function Serials({
  items,
}: {
  items: { serialNumber: string; status?: number; usedAt?: string | null }[];
}) {
  return (
    <section aria-label="序號" className={cn(frame, "p-4")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-black">序號 {items.length} 張</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            navigator.clipboard
              .writeText(items.map(c => c.serialNumber).join("\n"))
              .then(() => toast.success("已複製全部序號"))
              .catch(() => toast.error("這裡不能複製，請長按選取"))
          }
        >
          全部複製
        </Button>
      </div>
      <ul className="mt-2 divide-y divide-dashed divide-caramel-soft">
        {items.map(c => (
          <li key={c.serialNumber} className="flex min-h-12 items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-sm break-all">{c.serialNumber}</span>
              {c.status !== undefined && (
                <span
                  className={cn("block text-xs", c.status === 1 ? "text-muted-foreground" : "")}
                >
                  {c.status === 1
                    ? `${c.usedAt ? `${dateTimeLabel(c.usedAt)} ` : ""}已兌換`
                    : "未兌換"}
                </span>
              )}
            </span>
            <CopyButton text={c.serialNumber} label="複製這張序號" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Binder({ s, onBound }: { s: SponsorshipDetail; onBound: (next: Sponsorship) => void }) {
  const [pick, setPick] = useState<SponsorPlayerHit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bind = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ bound: boolean; sponsorship: Sponsorship }>(
        `/api${BASE}/${s.id}/bind`,
        { userId: pick.id },
        { skipForbiddenRedirect: true }
      );
      onBound({ ...r.data.sponsorship, player: pick });
      setPick(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="補綁玩家"
      className="grid gap-3 rounded-[20px] border-2 border-dashed border-caramel bg-slot/60 p-4"
    >
      <h2 className="font-heading text-lg font-black">還沒綁玩家</h2>
      <PlayerSearch label="要綁給誰" onPick={p => setPick(p)} />
      <ConfirmDialog
        open={pick !== null}
        onOpenChange={o => !o && (setPick(null), setError(null))}
        title={`綁給 ${playerName(pick)}？`}
        description="綁定後不能更換。"
        confirmText="綁定"
        busy={busy}
        error={error}
        onConfirm={bind}
      >
        {pick && <PlayerLine player={pick} />}
      </ConfirmDialog>
    </section>
  );
}

export default function SponsorshipRecord() {
  const { id } = useParams();
  const detail = useApiData(() => get<SponsorshipDetail>(`/${id}`), true, [id]);
  // 補綁成功後直接換掉，不重抓（重抓會先閃空白）
  const [local, setLocal] = useState<SponsorshipDetail | null>(null);
  const s = local?.id === Number(id) ? local : detail.data;
  const cards = useApiData(
    () =>
      get<{ items: { key: string; name: string }[] }>("/cards").then(
        r => new Map(r.items.map(c => [c.key, c.name]))
      ),
    Boolean(s?.cardKey),
    [s?.cardKey]
  );

  useEffect(() => {
    document.title = `贊助 No.${id}`;
  }, [id]);

  if (detail.loading) return <Skeleton className="mx-auto h-96 max-w-xl rounded-[20px]" />;
  if (!s) {
    return (
      <div className="mx-auto grid max-w-xl gap-3">
        <LoadError message="找不到這筆紀錄，或載入失敗。" onRetry={detail.reload} />
        <Button variant="ghost" asChild className="justify-self-start">
          <Link to={BASE}>回帳本</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-xl gap-4 pt-2 lg:max-w-4xl lg:grid-cols-2 lg:items-start lg:gap-x-8">
      <h1 className="sr-only">贊助 No.{s.id}</h1>
      <Receipt
        s={s}
        number={s.id}
        cardName={s.cardKey ? (cards.data?.get(s.cardKey) ?? s.cardKey) : null}
      />
      <div className="grid gap-4">
        {s.userId !== null ? (
          <section aria-label="玩家" className={cn(frame, "p-4")}>
            {s.player ? (
              <PlayerLine player={s.player} to={`${BASE}/players/${s.userId}`} />
            ) : (
              <Link
                to={`${BASE}/players/${s.userId}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                玩家 #{s.userId}
              </Link>
            )}
            {s.boundAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                補綁於 {dateTimeLabel(s.boundAt)}
              </p>
            )}
          </section>
        ) : s.type === "history" ? (
          <Binder s={s} onBound={next => setLocal({ ...s, ...next, coupons: s.coupons })} />
        ) : null}
        {s.coupons.length > 0 && <Serials items={s.coupons} />}
      </div>
    </div>
  );
}
