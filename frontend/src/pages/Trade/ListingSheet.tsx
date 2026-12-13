import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { dateTimeLabel } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { ListingDetail, ListingStatus } from "@/types/api";
import type { Cancelable, Deal } from "./Deals";
import useLoad from "./useLoad";
import { get, stoneText } from "./shared";

const STAMP: Record<Exclude<ListingStatus, "open">, { text: string; cls: string }> = {
  sold: { text: "成交", cls: "border-cherry text-cherry" },
  cancelled: { text: "已撤下", cls: "border-caramel-soft text-muted-foreground" },
  invalid: { text: "失效", cls: "border-caramel-soft text-muted-foreground" },
};

function blockText(d: ListingDetail) {
  const v = d.viewer;
  switch (v.blockReason) {
    case "ALREADY_OWNED":
      return "你已經有這隻了。";
    case "INSUFFICIENT_FUNDS":
      return `女神石不夠，還差 ${stoneText(d.price - v.balance)}。`;
    case "NOT_OWNED":
      return "你有這隻角色才能賣給他。";
    default:
      return null;
  }
}

// 單張掛單：Bot 卡片、我的掛單點進來看的。依狀態給成交、賣給他或撤下。
export default function ListingSheet({
  open,
  id,
  rev,
  onClose,
  onDeal,
  onCancel,
  onOpenCharacter,
}: {
  open: boolean;
  id: number | null;
  rev: number;
  onClose: () => void;
  onDeal: (d: Deal) => void;
  onCancel: (c: Cancelable) => void;
  onOpenCharacter: (itemId: number) => void;
}) {
  const d = useLoad(
    () => get<ListingDetail>(`/api/public-market/listings/${id}`),
    id ? `listing-${id}` : null,
    rev
  );
  const l = d.data;
  const buy = l?.orderType === "buy";
  const v = l?.viewer;
  const mine = v ? v.isSeller || v.isRequester : false;
  const block = l ? blockText(l) : null;

  const rows: [string, string][] = l
    ? [
        [buy ? "收購方" : "賣家", (buy ? l.buyerName : l.sellerName) ?? "玩家"],
        ...(l.status === "sold"
          ? ([[buy ? "賣給他的人" : "買家", (buy ? l.sellerName : l.buyerName) ?? "玩家"]] as [
              string,
              string,
            ][])
          : []),
        ["掛上去", dateTimeLabel(l.createdAt)],
        ...(l.soldAt ? ([["成交", dateTimeLabel(l.soldAt)]] as [string, string][]) : []),
        ...(l.closedAt && !l.soldAt
          ? ([["結束", dateTimeLabel(l.closedAt)]] as [string, string][])
          : []),
        ...(l.refundedAmount
          ? ([["已退回", stoneText(l.refundedAmount)]] as [string, string][])
          : []),
      ]
    : [];

  return (
    <InfoSheet
      open={open}
      onOpenChange={o => !o && onClose()}
      title={l ? `${l.name}的${buy ? "收購單" : "賣單"}` : "掛單"}
      description="單張掛單的內容與可以做的事"
      className="grid gap-5"
    >
      {d.loading && <Skeleton className="h-48 rounded-2xl" />}
      {d.error && <LoadError message="找不到這筆掛單，可能已經結束了。" onRetry={d.reload} />}
      {l && v && (
        <>
          <div className="flex items-center gap-4">
            {l.headImage && (
              <img
                src={l.headImage}
                alt=""
                className="size-20 shrink-0 rounded-2xl border-2 border-caramel object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm text-cherry">
                <span aria-hidden="true">{"★".repeat(l.star)}</span>
                <span className="sr-only">{l.star} 星</span>
              </p>
              <p className="font-heading text-3xl font-black tabular-nums">{stoneText(l.price)}</p>
              {buy && (
                <p className="text-xs text-muted-foreground">
                  賣給他實收 {stoneText(l.netProceeds)}
                </p>
              )}
            </div>
            {l.status !== "open" && (
              <span
                className={cn(
                  "-rotate-8 rounded-full border-3 px-3 py-1 font-heading text-lg font-black",
                  STAMP[l.status].cls
                )}
              >
                {STAMP[l.status].text}
              </span>
            )}
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {rows.map(([k, val]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right tabular-nums">{val}</dd>
              </div>
            ))}
          </dl>

          {l.status === "open" && block && (
            <p className="rounded-xl bg-slot px-3 py-2 text-sm">{block}</p>
          )}

          <div className="grid gap-2">
            {l.status === "open" && (v.canBuy || v.canFulfill) && (
              <Button
                onClick={() =>
                  onDeal({
                    id: l.id,
                    orderType: l.orderType,
                    name: l.name,
                    price: l.price,
                    fee: l.fee,
                    netProceeds: l.netProceeds,
                    who: (buy ? l.buyerName : l.sellerName) ?? null,
                  })
                }
              >
                {v.canBuy ? "買下" : "賣給他"}
              </Button>
            )}
            {l.status === "open" && mine && (
              <Button
                variant="destructive"
                onClick={() =>
                  onCancel({ id: l.id, orderType: l.orderType, name: l.name, price: l.price })
                }
              >
                撤下
              </Button>
            )}
            <Button variant="outline" onClick={() => onOpenCharacter(l.itemId)}>
              看{l.name}的其他單
            </Button>
          </div>
        </>
      )}
    </InfoSheet>
  );
}
