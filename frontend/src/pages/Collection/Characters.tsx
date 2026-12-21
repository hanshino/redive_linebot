import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import FilterChips from "@/components/FilterChips";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { errorText } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { InventoryRow, PoolCharacter, ShopItem } from "@/types/api";
import { stones as stoneText } from "@/lib/format";

const GOD_STONE = 999;

type Char = PoolCharacter & { owned: boolean; price: number | null };
type Filter = "missing" | "buyable" | "owned";

const fetchChars = () =>
  Promise.all([
    api.get<InventoryRow[]>("/api/inventory"),
    api.get<PoolCharacter[]>("/api/inventory/pool"),
    api.get<ShopItem[]>("/api/god-stone-shop"),
  ]).then(([inv, pool, shop]) => {
    const owned = new Set(inv.data.filter(r => r.itemId !== GOD_STONE).map(r => r.itemId));
    const price = new Map(shop.data.filter(s => s.isEnable).map(s => [s.itemId, Number(s.price)]));
    return pool.data
      .filter(c => c.itemId !== GOD_STONE)
      .map<Char>(c => ({ ...c, owned: owned.has(c.itemId), price: price.get(c.itemId) ?? null }));
  });

function Tile({
  c,
  stones,
  eager,
  onOpen,
}: {
  c: Char;
  stones: number | null;
  eager: boolean;
  onOpen: () => void;
}) {
  const canPay = c.price !== null && stones !== null && stones >= c.price;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full gap-1.5 rounded-2xl text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50 transition-transform active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        <span className="relative block aspect-square">
          <img
            src={c.headImage}
            alt=""
            loading={eager ? "eager" : "lazy"}
            className={cn(
              "size-full rounded-2xl border-2 object-cover",
              c.owned ? "border-caramel" : "border-dashed border-caramel-soft"
            )}
          />
          {c.owned && (
            <CheckIcon
              className="absolute right-1 bottom-1 size-5 rounded-full bg-cherry p-0.5 text-primary-foreground"
              aria-hidden="true"
            />
          )}
          {!c.owned && c.price !== null && (
            <span
              className={cn(
                "absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full px-1.5 text-[11px] font-bold whitespace-nowrap tabular-nums",
                canPay ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {stoneText(c.price)}
            </span>
          )}
        </span>
        <span className="mt-1 truncate text-xs font-bold">{c.name}</span>
      </button>
    </li>
  );
}

function Detail({
  c,
  stones,
  onBought,
}: {
  c: Char;
  stones: number | null;
  onBought: (remain: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buy = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ remainGodStone: number }>("/api/god-stone-shop/purchase", {
        itemId: c.itemId,
        itemCount: 1,
      });
      onBought(res.data.remainGodStone);
    } catch (err) {
      setError(errorText(err, {}, "沒換成，請稍後再試"));
    } finally {
      setBusy(false);
    }
  };

  const short = c.price !== null && stones !== null ? c.price - stones : null;

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <img
          src={c.headImage}
          alt=""
          className="size-20 shrink-0 rounded-2xl border-2 border-caramel object-cover"
        />
        <div className="grid gap-0.5">
          <span className="font-heading font-bold text-cherry">{"★".repeat(c.star)}</span>
          <span className="text-sm text-muted-foreground">
            {c.owned ? "已經收進收藏了" : "還沒有"}
          </span>
        </div>
      </div>

      {c.owned ? (
        <Button asChild variant="outline" className="min-h-11">
          <Link to={`/trade/sell?characterId=${c.itemId}`}>拿去交易所掛賣</Link>
        </Button>
      ) : c.price === null ? (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            女神石商店沒有賣，可以在群組 #抽，或到交易所找人買。
          </p>
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/trade/market">去交易所</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            <dt className="text-muted-foreground">價格</dt>
            <dd className="text-right font-heading font-bold tabular-nums">{stoneText(c.price)}</dd>
            {stones !== null && (
              <>
                <dt className="text-muted-foreground">你有</dt>
                <dd className="text-right tabular-nums">{stoneText(stones)}</dd>
              </>
            )}
          </dl>
          <Button
            className="min-h-11 disabled:opacity-100"
            variant={short !== null && short > 0 ? "outline" : "default"}
            onClick={buy}
            disabled={busy || (short !== null && short > 0)}
          >
            {short !== null && short > 0
              ? `還差 ${stoneText(short)}`
              : busy
                ? "兌換中…"
                : `${stoneText(c.price)} 換${c.name}`}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "missing", label: "缺的" },
  { key: "buyable", label: "商店有賣" },
  { key: "owned", label: "有的" },
];

// 角色圖鑑：預設看缺的，商店有賣的掛價籤，點了直接換。
export default function Characters({
  stones,
  onSpent,
}: {
  stones: number | null;
  onSpent: (remain: number) => void;
}) {
  const data = useApiData(fetchChars, true, []);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>("missing");
  const [openId, setOpenId] = useState<number | null>(null);
  // 換到的角色先記在這裡，不重抓整份圖鑑（重抓會讓抽屜閃一下）
  const [bought, setBought] = useState<number[]>([]);

  // Flex 卡的舊連結 /gacha/exchange?exchangeId= 會導到這裡，直接打開那隻；關掉時拿掉參數
  const deepLink = Number(params.get("exchangeId")) || null;
  const shownId = openId ?? deepLink;
  const close = () => {
    setOpenId(null);
    if (deepLink)
      setParams(
        p => {
          p.delete("exchangeId");
          return p;
        },
        { replace: true }
      );
  };

  const chars = useMemo(
    () => data.data?.map(c => (bought.includes(c.itemId) ? { ...c, owned: true } : c)) ?? null,
    [data.data, bought]
  );
  const groups = useMemo(() => {
    if (!chars) return [];
    const list = chars.filter(c =>
      filter === "owned" ? c.owned : filter === "buyable" ? !c.owned && c.price !== null : !c.owned
    );
    const stars = [...new Set(list.map(c => c.star))].sort((a, b) => b - a);
    return stars.map(star => ({
      star,
      // 商店有賣的排前面，便宜的先
      items: list
        .filter(c => c.star === star)
        .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)),
    }));
  }, [chars, filter]);

  if (data.loading) {
    return (
      <>
        <Skeleton className="mb-4 h-10 rounded-full" />
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
          {Array.from({ length: 16 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-2xl" />
          ))}
        </div>
      </>
    );
  }
  if (!chars) {
    return <LoadError message="角色載入失敗，請檢查網路後再試一次。" onRetry={data.reload} />;
  }

  const ownedCount = chars.filter(c => c.owned).length;
  const counts: Record<Filter, number> = {
    missing: chars.length - ownedCount,
    buyable: chars.filter(c => !c.owned && c.price !== null).length,
    owned: ownedCount,
  };
  const open = chars.find(c => c.itemId === shownId) ?? null;

  return (
    <>
      <div className="mb-4 grid gap-1.5">
        <p className="text-sm text-muted-foreground">
          收了{" "}
          <span className="font-heading text-base font-bold text-foreground">{ownedCount}</span> /{" "}
          {chars.length} 位
        </p>
        <Progress
          value={chars.length ? (ownedCount / chars.length) * 100 : 0}
          className="h-2.5"
          aria-label={`收集進度 ${ownedCount} / ${chars.length}`}
        />
      </div>

      <div className="mb-4">
        <FilterChips
          label="篩選角色"
          value={filter}
          onChange={setFilter}
          chips={FILTERS.map(f => ({ ...f, count: counts[f.key] }))}
        />
      </div>

      {groups.length === 0 ? (
        <p className="rounded-[18px] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          {filter === "owned"
            ? "還沒有角色，到群組 #抽 試試手氣"
            : filter === "buyable"
              ? chars.some(c => c.price !== null)
                ? "商店賣的你都有了"
                : "商店現在沒有賣角色"
              : "全部收齊了！"}
        </p>
      ) : (
        <div className="grid gap-6">
          {groups.map((g, gi) => (
            <section key={g.star} aria-labelledby={`star-${g.star}`}>
              <h2
                id={`star-${g.star}`}
                className="mb-2 flex items-baseline gap-2 font-heading text-base font-bold"
              >
                {"★".repeat(g.star)}
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                  {g.items.length}
                </span>
              </h2>
              <ul className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
                {g.items.map((c, i) => (
                  <Tile
                    key={c.itemId}
                    c={c}
                    stones={stones}
                    eager={gi === 0 && i < 8}
                    onOpen={() => setOpenId(c.itemId)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <InfoSheet
        open={open !== null}
        onOpenChange={o => !o && close()}
        title={open?.name ?? ""}
        description="角色詳情"
      >
        {open && (
          <Detail
            key={open.itemId}
            c={open}
            stones={stones}
            onBought={remain => {
              setBought(b => [...b, open.itemId]);
              onSpent(remain);
            }}
          />
        )}
      </InfoSheet>
    </>
  );
}
