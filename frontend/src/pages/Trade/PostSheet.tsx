import { useState } from "react";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import api from "@/lib/api";
import { apiError, errorText } from "@/lib/errors";
import type { InventoryRow, MarketSummary, OrderType, RecentTrade } from "@/types/api";
import type { CharInfo } from "./CharacterSheet";
import useLoad from "./useLoad";
import { fetchPool, get, stoneText, type BoardRow } from "./shared";

const MAX_PRICE = 10_000_000;

type Pick = CharInfo & { itemId: number };

function Picker({
  chars,
  type,
  onPick,
}: {
  chars: Pick[];
  type: OrderType;
  onPick: (itemId: number) => void;
}) {
  const [q, setQ] = useState("");
  const shown = chars.filter(c => !q.trim() || c.name.includes(q.trim()));
  if (chars.length === 0)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {type === "sell" ? "你還沒有角色可以賣。在群組 #抽 抽到角色再來。" : "全部角色你都有了。"}
      </p>
    );
  return (
    <div className="grid gap-3">
      <label className="relative block">
        <span className="sr-only">找角色</span>
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={type === "sell" ? "要賣哪一隻" : "想收哪一隻"}
          className="h-11 rounded-full border-2 border-caramel-soft bg-card pl-9"
        />
      </label>
      {shown.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">找不到「{q.trim()}」</p>
      ) : (
        <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-5">
          {shown.map(c => (
            <li key={c.itemId}>
              <button
                type="button"
                onClick={() => onPick(c.itemId)}
                className="grid w-full gap-1 rounded-2xl text-center outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100"
              >
                <img
                  src={c.headImage}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full rounded-2xl border-2 border-caramel object-cover"
                />
                <span className="truncate text-xs font-bold">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Form({
  type,
  char,
  owns,
  board,
  summary,
  onRepick,
  onOpenCharacter,
  onStale,
  onDone,
}: {
  onOpenCharacter: () => void;
  onStale: () => void;
  type: OrderType;
  char: Pick;
  owns: boolean | null;
  board: BoardRow | undefined;
  summary: MarketSummary | null;
  onRepick: () => void;
  onDone: (message: string) => void;
}) {
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recent = useLoad(
    () => get<RecentTrade[]>("/api/public-market/recent-trades", { itemId: char.itemId }),
    `recent-${char.itemId}`
  );

  const sell = type === "sell";
  const price = /^\d+$/.test(raw) ? Number(raw) : null;
  const valid = price !== null && price >= 1 && price <= MAX_PRICE;
  const feePercent = summary?.feePercent ?? 5;
  const fee = valid ? Math.ceil((price * feePercent) / 100) : 0;
  const balance = summary?.balance ?? null;
  const full = summary ? summary.myOpenCount >= summary.maxOpen : false;
  const short = !sell && valid && balance !== null ? price - balance : 0;

  const blocker = full
    ? `最多同時掛 ${summary!.maxOpen} 張單，先撤下一張再來。`
    : sell && owns === false
      ? "你沒有這隻角色。"
      : !sell && owns === true
        ? "你已經有這隻了，不用收購。"
        : null;

  const refs: [string, number][] = [
    ...(board?.ask ? ([["最低售價", board.ask.price]] as [string, number][]) : []),
    ...(board?.bid ? ([["最高收購", board.bid.price]] as [string, number][]) : []),
    ...(recent.data?.[0] ? ([["上次成交", recent.data[0].price]] as [string, number][]) : []),
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || blocker || short > 0) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(
        "/api/public-market/listings",
        { itemId: char.itemId, price, orderType: type },
        { skipForbiddenRedirect: true }
      );
      onDone(sell ? `${char.name}掛上去了` : `${char.name}的收購單發出去了`);
    } catch (err) {
      setError(errorText(err, {}, "沒掛上去，請稍後再試"));
      // 上限、餘額都可能已經變了，重抓 summary
      if (apiError(err).status === 409) onStale();
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="flex items-center gap-4">
        <img
          src={char.headImage}
          alt=""
          className="size-16 shrink-0 rounded-2xl border-2 border-caramel object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-lg font-black">{char.name}</p>
          {char.star > 0 && (
            <p className="text-sm text-cherry">
              <span aria-hidden="true">{"★".repeat(char.star)}</span>
              <span className="sr-only">{char.star} 星</span>
            </p>
          )}
        </div>
        <Button type="button" variant="ghost" onClick={onRepick}>
          換一隻
        </Button>
      </div>

      {blocker ? (
        <p className="rounded-xl bg-slot px-3 py-2 text-sm">{blocker}</p>
      ) : (
        <>
          <div className="grid gap-2">
            <label htmlFor="trade-price" className="font-heading font-bold">
              {sell ? "賣多少" : "出多少收購"}
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-heading text-xl font-black text-muted-foreground"
              >
                ◆
              </span>
              <Input
                id="trade-price"
                aria-label="價格"
                inputMode="numeric"
                autoComplete="off"
                value={raw}
                onChange={e => setRaw(e.target.value.replace(/[^\d]/g, "").slice(0, 8))}
                aria-invalid={raw !== "" && !valid}
                className="h-14 rounded-2xl border-2 border-caramel bg-card pl-10 font-heading text-2xl font-black tabular-nums md:text-2xl"
              />
            </div>
            {refs.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="帶入參考價">
                {refs.map(([label, p]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setRaw(String(p))}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-caramel-soft px-3 text-sm outline-none hover:border-caramel focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="text-muted-foreground">{label}</span>
                    <b className="font-heading tabular-nums">{stoneText(p)}</b>
                  </button>
                ))}
              </div>
            )}
            {raw !== "" && !valid && (
              <p className="text-sm text-destructive">價格要在 1 到 10,000,000 之間。</p>
            )}
          </div>

          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            {sell ? (
              <>
                <dt className="text-muted-foreground">手續費 {feePercent}%</dt>
                <dd className="text-right tabular-nums">{`−${stoneText(valid ? fee : 0)}`}</dd>
                <dt className="text-muted-foreground">賣掉後你拿到</dt>
                <dd className="text-right font-heading font-black tabular-nums">
                  {stoneText(valid ? price - fee : 0)}
                </dd>
              </>
            ) : (
              <>
                <dt className="text-muted-foreground">現在先預扣</dt>
                <dd className="text-right font-heading font-black tabular-nums">
                  {stoneText(valid ? price : 0)}
                </dd>
                {balance !== null && (
                  <>
                    <dt className="text-muted-foreground">預扣後剩</dt>
                    <dd className="text-right tabular-nums">
                      {!valid
                        ? stoneText(balance)
                        : short <= 0
                          ? stoneText(balance - price)
                          : "不夠"}
                    </dd>
                  </>
                )}
              </>
            )}
            {summary && (
              <>
                <dt className="text-muted-foreground">你的掛單</dt>
                <dd className="text-right tabular-nums">
                  {summary.myOpenCount} / {summary.maxOpen}
                </dd>
              </>
            )}
          </dl>

          {valid && !sell && board?.ask && price >= board.ask.price && (
            <p className="rounded-xl bg-slot px-3 py-2 text-sm">
              有人賣 {stoneText(board.ask.price)}，
              <button
                type="button"
                onClick={onOpenCharacter}
                className="font-bold text-cherry underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                直接買
              </button>
              比較快。
            </p>
          )}
          {valid && sell && board?.bid && price <= board.bid.price && (
            <p className="rounded-xl bg-slot px-3 py-2 text-sm">
              有人出 {stoneText(board.bid.price)} 收購，
              <button
                type="button"
                onClick={onOpenCharacter}
                className="font-bold text-cherry underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                直接賣給他
              </button>
              比較快。
            </p>
          )}
          {short > 0 && (
            <p className="text-sm text-destructive">女神石不夠，還差 {stoneText(short)}。</p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <Button type="submit" disabled={!valid || busy || short > 0}>
            {busy ? "處理中…" : sell ? "掛上去" : "發出收購單"}
          </Button>
        </>
      )}
    </form>
  );
}

// 掛賣／收購：同一張表，錢的方向相反。先選角色（從收藏頁來的會帶好），再填價格。
export default function PostSheet({
  open,
  onStale,
  type,
  itemId,
  owned,
  board,
  summary,
  ownedError,
  onRetry,
  onPick,
  onOpenCharacter,
  onClose,
  onDone,
}: {
  open: boolean;
  onStale: () => void;
  onOpenCharacter: (itemId: number) => void;
  ownedError: boolean;
  onRetry: () => void;
  type: OrderType | null;
  itemId: number | null;
  owned: InventoryRow[] | null;
  board: BoardRow[] | null;
  summary: MarketSummary | null;
  onPick: (itemId: number | null) => void;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const ownedSet = owned ? new Set(owned.map(r => r.itemId)) : null;
  // 收購要列「還沒有的角色」；星數也只有圖鑑有（背包列沒有）
  const pool = useLoad(fetchPool, type ? "pool" : null);

  const choices: Pick[] | null =
    type === "sell"
      ? (owned?.map(r => ({ itemId: r.itemId, name: r.name, headImage: r.headImage, star: 0 })) ??
        null)
      : pool.data && ownedSet
        ? pool.data.filter(c => !ownedSet.has(c.itemId))
        : null;

  const fromPool = pool.data?.find(c => c.itemId === itemId);
  const fromBoard = board?.find(r => r.itemId === itemId);
  const fromOwned = owned?.find(r => r.itemId === itemId);
  // 星數只有圖鑑跟掛單簿有；背包列沒有，拿不到就不畫
  const star = fromPool?.star ?? fromBoard?.star ?? 0;
  const char: Pick | null =
    itemId === null
      ? null
      : fromPool
        ? { ...fromPool, star }
        : fromBoard
          ? { itemId, name: fromBoard.name, headImage: fromBoard.headImage, star }
          : fromOwned
            ? { itemId, name: fromOwned.name, headImage: fromOwned.headImage, star }
            : null;

  const sell = type === "sell";
  const loading = owned === null || pool.data === null;

  return (
    <InfoSheet
      open={open}
      onOpenChange={o => !o && onClose()}
      title={sell ? "掛賣角色" : "發收購單"}
      description={sell ? "選一隻你有的角色，訂價掛上交易所" : "選一隻你還沒有的角色，出價收購"}
    >
      {pool.error || ownedError ? (
        <LoadError onRetry={pool.error ? pool.reload : onRetry} />
      ) : loading ? (
        <Skeleton className="h-60 rounded-2xl" />
      ) : char && type ? (
        <Form
          key={`${type}-${char.itemId}`}
          type={type}
          char={char}
          owns={ownedSet ? ownedSet.has(char.itemId) : null}
          board={fromBoard}
          summary={summary}
          onRepick={() => onPick(null)}
          onOpenCharacter={() => onOpenCharacter(char.itemId)}
          onStale={onStale}
          onDone={onDone}
        />
      ) : itemId !== null ? (
        <div className="grid justify-items-center gap-3 py-6 text-sm text-muted-foreground">
          找不到這隻角色。
          <Button variant="outline" onClick={() => onPick(null)}>
            換一隻
          </Button>
        </div>
      ) : (
        type && choices && <Picker chars={choices} type={type} onPick={onPick} />
      )}
    </InfoSheet>
  );
}
