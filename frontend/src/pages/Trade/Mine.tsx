import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ClosedListing, MarketListing } from "@/types/api";
import type { Cancelable } from "./Deals";
import { shortDate, stoneText } from "./shared";

function Avatar({ src }: { src: string | null }) {
  return src ? (
    <img
      src={src}
      alt=""
      className="size-11 shrink-0 rounded-xl border-2 border-caramel object-cover"
    />
  ) : (
    <span className="size-11 shrink-0 rounded-xl border-2 border-dashed border-caramel-soft" />
  );
}

function Kind({ label }: { label: "賣" | "買" | "收" }) {
  const buy = label !== "賣";
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-xs font-bold leading-5",
        buy
          ? "bg-slot text-foreground"
          : "bg-caramel text-custard dark:bg-custard dark:text-on-custard"
      )}
    >
      {label}
    </span>
  );
}

// 結束的單用一句話講結果：角色往哪去、錢怎麼走。
function outcome(l: ClosedListing): { text: string; amount: string | null; plus: boolean } {
  const who = l.counterpartyName ?? "玩家";
  if (l.status === "sold") {
    return l.role === "seller"
      ? { text: `賣給 ${who}`, amount: `+${stoneText(l.netProceeds)}`, plus: true }
      : { text: `跟 ${who} 買到`, amount: `−${stoneText(l.price)}`, plus: false };
  }
  if (l.status === "cancelled")
    return {
      text: l.refundedAmount ? `撤下，退回 ${stoneText(l.refundedAmount)}` : "撤下",
      amount: null,
      plus: false,
    };
  return {
    text: l.refundedAmount ? `失效，退回 ${stoneText(l.refundedAmount)}` : "失效，自動下架",
    amount: null,
    plus: false,
  };
}

export default function Mine({
  open,
  closed,
  onOpen,
  onCancel,
}: {
  open: MarketListing[];
  closed: ClosedListing[];
  onOpen: (id: number) => void;
  onCancel: (c: Cancelable) => void;
}) {
  const reserved = open.filter(l => l.orderType === "buy").reduce((s, l) => s + l.price, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-x-8">
      <section aria-labelledby="open-h" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="open-h" className="font-heading text-lg font-black">
            掛著的單
          </h2>
          {reserved > 0 && (
            <p className="text-sm text-muted-foreground">
              收購預扣{" "}
              <b className="font-heading text-foreground tabular-nums">{stoneText(reserved)}</b>
            </p>
          )}
        </div>
        {open.length === 0 ? (
          <p className="rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-6 text-center text-sm text-muted-foreground">
            沒有掛著的單。
          </p>
        ) : (
          <ul className="rounded-[20px] border-2 border-caramel bg-card px-1">
            {open.map(l => {
              const buy = l.orderType === "buy";
              return (
                <li
                  key={l.id}
                  className="flex items-center gap-1 border-t border-dashed border-caramel-soft first:border-0"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(l.id)}
                    className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Avatar src={l.headImage} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <Kind label={buy ? "收" : "賣"} />
                        <span className="truncate font-bold">{l.name}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {shortDate(l.createdAt)}
                        {!buy && `，實拿 ${stoneText(l.netProceeds)}`}
                      </span>
                    </span>
                    <span className="font-heading font-black tabular-nums">
                      {stoneText(l.price)}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    aria-label={`撤下${l.name}的${buy ? "收購單" : "賣單"}`}
                    onClick={() =>
                      onCancel({ id: l.id, orderType: l.orderType, name: l.name, price: l.price })
                    }
                  >
                    撤下
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="closed-h" className="grid gap-3">
        <h2 id="closed-h" className="font-heading text-lg font-black">
          結束的單
        </h2>
        {closed.length === 0 ? (
          <p className="rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-6 text-center text-sm text-muted-foreground">
            還沒有成交或撤下的單。
          </p>
        ) : (
          <ol className="rounded-[20px] border-2 border-caramel bg-card px-1">
            {closed.map(l => {
              const o = outcome(l);
              const at = l.soldAt ?? l.closedAt ?? l.createdAt;
              return (
                <li
                  key={l.id}
                  className="border-t border-dashed border-caramel-soft first:border-0"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(l.id)}
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Avatar src={l.headImage} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <Kind
                          label={
                            l.status === "sold"
                              ? l.role === "seller"
                                ? "賣"
                                : "買"
                              : l.orderType === "buy"
                                ? "收"
                                : "賣"
                          }
                        />
                        <span className="truncate font-bold">{l.name}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {shortDate(at)} {o.text}
                      </span>
                    </span>
                    {o.amount && (
                      <span
                        className={cn(
                          "font-heading font-black tabular-nums",
                          o.plus ? "text-cherry" : "text-foreground"
                        )}
                      >
                        {o.amount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
