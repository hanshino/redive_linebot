import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import api from "@/lib/api";
import { apiError, errorText } from "@/lib/errors";
import type { OrderType } from "@/types/api";
import { stoneText } from "./shared";

export interface Deal {
  id: number;
  orderType: OrderType;
  name: string;
  price: number;
  fee: number;
  netProceeds: number;
  /** 對手方：賣單是賣家，收購單是收購方 */
  who: string | null;
}

function Rows({ rows }: { rows: [string, string, boolean?][] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
      {rows.map(([k, v, strong]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd
            className={
              strong ? "text-right font-heading font-black tabular-nums" : "text-right tabular-nums"
            }
          >
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// 買下賣單／把角色賣給收購單。成交是不可逆的，一律先確認。
// 409（被別人搶先、對方已下架…）時通知外層重抓，錯誤訊息留在框裡。
export function DealDialog({
  deal,
  balance,
  onClose,
  onDone,
  onStale,
}: {
  deal: Deal | null;
  balance: number | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buying = deal?.orderType === "sell";
  const short = buying && balance !== null && deal ? deal.price - balance : 0;

  const confirm = async () => {
    if (!deal) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(
        `/api/public-market/listings/${deal.id}/${buying ? "purchase" : "fulfill"}`,
        {},
        { skipForbiddenRedirect: true }
      );
      onDone(
        buying ? `買到${deal.name}了` : `已把${deal.name}賣出，收到 ${stoneText(deal.netProceeds)}`
      );
    } catch (err) {
      setError(errorText(err, {}, "沒有成交，請稍後再試"));
      if ([404, 409].includes(apiError(err).status ?? 0)) onStale();
    } finally {
      setBusy(false);
    }
  };

  if (!deal) return null;
  return (
    <ConfirmDialog
      open
      onOpenChange={o => !o && onClose()}
      title={buying ? `買下${deal.name}？` : `把${deal.name}賣給${deal.who ?? "對方"}？`}
      description={buying ? "拿到的是基礎星數。" : "角色會直接交給對方，升星強化不會跟著過去。"}
      confirmText={buying ? "買下" : "賣給他"}
      onConfirm={confirm}
      busy={busy}
      disabled={short > 0}
      error={error ?? (short > 0 ? `女神石不夠，還差 ${stoneText(short)}` : null)}
    >
      <Rows
        rows={
          buying
            ? [
                ["價格", stoneText(deal.price), true],
                ...(balance !== null
                  ? ([
                      ["你有", stoneText(balance)],
                      ["買完剩", short > 0 ? "不夠" : stoneText(balance - deal.price)],
                    ] as [string, string][])
                  : []),
              ]
            : [
                ["收購價", stoneText(deal.price)],
                ["手續費", `−${stoneText(deal.fee)}`],
                ["你拿到", stoneText(deal.netProceeds), true],
              ]
        }
      />
    </ConfirmDialog>
  );
}

export interface Cancelable {
  id: number;
  orderType: OrderType;
  name: string;
  price: number;
}

// 撤下自己的單。收購單的預扣全額退回。
export function CancelDialog({
  listing,
  onClose,
  onDone,
  onStale,
}: {
  listing: Cancelable | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (!listing) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.delete<{ refundedAmount?: number }>(
        `/api/public-market/listings/${listing.id}`,
        { skipForbiddenRedirect: true }
      );
      const refund = res.data.refundedAmount;
      onDone(refund ? `已撤下，退回 ${stoneText(refund)}` : "已撤下");
    } catch (err) {
      setError(errorText(err, {}, "沒撤下來，請稍後再試"));
      if ([404, 409].includes(apiError(err).status ?? 0)) onStale();
    } finally {
      setBusy(false);
    }
  };

  if (!listing) return null;
  const buy = listing.orderType === "buy";
  return (
    <ConfirmDialog
      open
      onOpenChange={o => !o && onClose()}
      title={`撤下${listing.name}的${buy ? "收購單" : "賣單"}？`}
      description={buy ? `預扣的 ${stoneText(listing.price)} 會退回給你。` : "不收手續費。"}
      confirmText="撤下"
      destructive
      onConfirm={confirm}
      busy={busy}
      error={error}
    />
  );
}
