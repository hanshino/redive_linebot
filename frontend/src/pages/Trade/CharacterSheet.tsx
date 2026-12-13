import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import type { MarketListing, OrderType, RecentTrade } from "@/types/api";
import type { Cancelable, Deal } from "./Deals";
import useLoad from "./useLoad";
import { ago, fetchPool, get, stoneText } from "./shared";

export interface CharInfo {
  name: string;
  star: number;
  headImage: string;
}

const fetchBook = (itemId: number) =>
  Promise.all([
    get<MarketListing[]>("/api/public-market/listings", { itemId, orderType: "sell" }),
    get<MarketListing[]>("/api/public-market/listings", { itemId, orderType: "buy" }),
    get<RecentTrade[]>("/api/public-market/recent-trades", { itemId }),
  ]).then(([sell, buy, recent]) => ({ sell, buy, recent }));

function BookRow({ l, who, action }: { l: MarketListing; who: string; action: React.ReactNode }) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-t border-dashed border-caramel-soft py-1.5 first:border-0">
      <span className="min-w-0 flex-1">
        <span className="block font-heading text-lg font-black tabular-nums">
          {stoneText(l.price)}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{who}</span>
      </span>
      {action}
    </li>
  );
}

// 一隻角色的買賣簿：誰在賣、誰在收，直接成交或自己掛一張。
export default function CharacterSheet({
  open,
  itemId,
  info,
  owned,
  rev,
  onClose,
  onDeal,
  onCancel,
  onPost,
}: {
  open: boolean;
  itemId: number | null;
  info: CharInfo | null;
  owned: boolean | null;
  rev: number;
  onClose: () => void;
  onDeal: (d: Deal) => void;
  onCancel: (c: Cancelable) => void;
  onPost: (type: OrderType) => void;
}) {
  const book = useLoad(() => fetchBook(itemId!), itemId ? `book-${itemId}` : null, rev);
  const first = book.data?.sell[0] ?? book.data?.buy[0];
  const needPool = itemId !== null && !info && book.data !== null && !first;
  const pool = useLoad(fetchPool, needPool ? "pool" : null);
  const fromPool = pool.data?.find(c => c.itemId === itemId);
  const head: CharInfo | null =
    info ??
    (first ? { name: first.name, star: first.star, headImage: first.headImage ?? "" } : null) ??
    (fromPool ? { name: fromPool.name, star: fromPool.star, headImage: fromPool.headImage } : null);

  const last = book.data?.recent[0];
  const mySell = book.data?.sell.some(l => l.mine);
  const myBuy = book.data?.buy.some(l => l.mine);

  return (
    <InfoSheet
      open={open}
      onOpenChange={o => !o && onClose()}
      title={head?.name ?? "角色"}
      description="這隻角色的賣單與收購單"
      className="grid gap-5"
    >
      <div className="flex items-center gap-4">
        {head ? (
          <img
            src={head.headImage}
            alt=""
            className="size-20 shrink-0 rounded-2xl border-2 border-caramel object-cover"
          />
        ) : (
          <Skeleton className="size-20 shrink-0 rounded-2xl" />
        )}
        <div className="grid gap-0.5">
          {head && (
            <span className="font-heading font-bold text-cherry">
              <span aria-hidden="true">{"★".repeat(head.star)}</span>
              <span className="sr-only">{head.star} 星</span>
            </span>
          )}
          {owned !== null && (
            <span className="text-sm text-muted-foreground">{owned ? "你有這隻" : "你還沒有"}</span>
          )}
          {last && (
            <span className="text-sm text-muted-foreground">
              上次成交{" "}
              <b className="font-heading text-foreground tabular-nums">{stoneText(last.price)}</b>，
              {ago(last.soldAt)}
            </span>
          )}
        </div>
      </div>

      {book.loading && <Skeleton className="h-40 rounded-2xl" />}
      {book.error && <LoadError onRetry={book.reload} />}
      {book.data && (
        <>
          <section aria-labelledby="sell-h">
            <h3 id="sell-h" className="font-heading font-black">
              在賣{" "}
              <span className="text-sm text-muted-foreground tabular-nums">
                {book.data.sell.length}
              </span>
            </h3>
            {book.data.sell.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">沒有人在賣。</p>
            ) : (
              <ul>
                {book.data.sell.map(l => (
                  <BookRow
                    key={l.id}
                    l={l}
                    who={l.mine ? "你的賣單" : (l.sellerName ?? "玩家")}
                    action={
                      l.mine ? (
                        <Button
                          variant="ghost"
                          aria-label="撤下你的賣單"
                          onClick={() =>
                            onCancel({ id: l.id, orderType: "sell", name: l.name, price: l.price })
                          }
                        >
                          撤下
                        </Button>
                      ) : owned !== false ? null : (
                        <Button
                          variant="outline"
                          aria-label={`買下 ${stoneText(l.price)} 的${l.name}`}
                          onClick={() =>
                            onDeal({
                              id: l.id,
                              orderType: "sell",
                              name: l.name,
                              price: l.price,
                              fee: l.fee,
                              netProceeds: l.netProceeds,
                              who: l.sellerName ?? null,
                            })
                          }
                        >
                          買下
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="buy-h">
            <h3 id="buy-h" className="font-heading font-black">
              在收購{" "}
              <span className="text-sm text-muted-foreground tabular-nums">
                {book.data.buy.length}
              </span>
            </h3>
            {book.data.buy.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">沒有人在收購。</p>
            ) : (
              <ul>
                {book.data.buy.map(l => (
                  <BookRow
                    key={l.id}
                    l={l}
                    who={
                      l.mine
                        ? "你的收購單"
                        : owned
                          ? `${l.buyerName ?? "玩家"}，你實收 ${stoneText(l.netProceeds)}`
                          : (l.buyerName ?? "玩家")
                    }
                    action={
                      l.mine ? (
                        <Button
                          variant="ghost"
                          aria-label="撤下你的收購單"
                          onClick={() =>
                            onCancel({ id: l.id, orderType: "buy", name: l.name, price: l.price })
                          }
                        >
                          撤下
                        </Button>
                      ) : owned ? (
                        <Button
                          variant="outline"
                          aria-label={`以 ${stoneText(l.price)} 賣給${l.buyerName ?? "玩家"}`}
                          onClick={() =>
                            onDeal({
                              id: l.id,
                              orderType: "buy",
                              name: l.name,
                              price: l.price,
                              fee: l.fee,
                              netProceeds: l.netProceeds,
                              who: l.buyerName ?? null,
                            })
                          }
                        >
                          賣給他
                        </Button>
                      ) : null
                    }
                  />
                ))}
              </ul>
            )}
          </section>

          {owned !== null && !(owned ? mySell : myBuy) && (
            <Button
              // 已經有人能直接成交時，自己掛單退成次要動作
              variant={
                (owned ? book.data.buy : book.data.sell).some(l => !l.mine) ? "outline" : "default"
              }
              onClick={() => onPost(owned ? "sell" : "buy")}
              className="w-full"
            >
              {owned ? "我也要掛賣" : "發收購單"}
            </Button>
          )}
        </>
      )}
    </InfoSheet>
  );
}
