import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { GemIcon, HandCoinsIcon, TagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import type {
  ClosedListing,
  MarketListing,
  MarketSummary,
  OrderType,
  RecentTrade,
} from "@/types/api";
import CharacterSheet from "./CharacterSheet";
import { CancelDialog, DealDialog, type Cancelable, type Deal } from "./Deals";
import ListingSheet from "./ListingSheet";
import { Board, RecentList, type BoardFilter } from "./Market";
import Mine from "./Mine";
import PostSheet from "./PostSheet";
import useLoad, { useLast } from "./useLoad";
import { fetchBoard, fetchOwned, get, posInt } from "./shared";

// 交易所：一頁價目板＋「我的掛單」分頁。掛賣、收購、單張掛單、角色買賣簿都是抽屜。
// 抽屜開著什麼全寫在網址上（?characterId= / ?post= / ?listing=），Bot 卡片與收藏頁的連結直接打開對的那一層。
export default function Trade() {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const tab = pathname.startsWith("/trade/my-listings") ? "mine" : "market";
  const ot = params.get("orderType");
  const filter: BoardFilter = ot === "sell" || ot === "buy" ? ot : "all";
  const pt = params.get("post");
  const post: OrderType | null = pt === "sell" || pt === "buy" ? pt : null;
  const charId = posInt(params.get("characterId"));
  const listingId = posInt(params.get("listing"));

  // 成交、掛單、撤單之後 +1：全部重抓，但保留舊資料不閃
  const [rev, setRev] = useState(0);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [cancel, setCancel] = useState<Cancelable | null>(null);

  const summary = useLoad(() => get<MarketSummary>("/api/public-market/summary"), "summary", rev);
  const board = useLoad(fetchBoard, "board", rev);
  const owned = useLoad(fetchOwned, "owned", rev);
  const recent = useLoad(
    () => get<RecentTrade[]>("/api/public-market/recent-trades"),
    "recent",
    rev
  );
  const mine = useLoad(
    () => get<{ open: MarketListing[]; closed: ClosedListing[] }>("/api/public-market/my-listings"),
    tab === "mine" ? "mine" : null,
    rev
  );

  useEffect(() => {
    document.title = tab === "mine" ? "我的掛單" : "交易所";
  }, [tab]);

  const go = (path: string, next: Record<string, string | null>, push = false) => {
    const q = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    const s = q.toString();
    const to = { pathname: path, search: s ? `?${s}` : "" };
    // 開抽屜推一筆歷史，手機返回鍵就是關抽屜；其餘原地換掉並保留這個標記
    navigate(to, push ? { state: { sheet: true } } : { replace: true, state });
  };
  const patch = (next: Record<string, string | null>) => go(pathname, next);
  const open = (next: Record<string, string | null>, path = pathname) => go(path, next, true);
  const close = (next: Record<string, string | null>) =>
    (state as { sheet?: boolean } | null)?.sheet ? navigate(-1) : patch(next);
  const openChar = (id: number) =>
    open({ characterId: String(id), listing: null, post: null }, "/trade/market");
  const refresh = () => setRev(r => r + 1);
  const done = (message: string) => {
    toast.success(message);
    setDeal(null);
    setCancel(null);
    refresh();
  };

  const charOpen = tab === "market" && !listingId && !post && charId !== null;
  const shownChar = useLast(charOpen ? charId : null);
  const shownListing = useLast(listingId);
  const postOpen = !listingId && post !== null;
  const postSnap = useLast(postOpen ? `${post}:${charId ?? ""}` : null);
  const [snapType, snapItem] = (postSnap ?? ":").split(":");
  const postType = postOpen ? post : snapType === "sell" || snapType === "buy" ? snapType : null;
  const postItem = postOpen ? charId : posInt(snapItem);

  const balance = summary.data?.balance ?? null;
  const ownedSet = owned.data ? new Set(owned.data.map(r => r.itemId)) : null;
  const charRow = board.data?.find(r => r.itemId === shownChar);
  const counts = {
    sell: board.data?.filter(r => r.ask).length,
    buy: board.data?.filter(r => r.bid).length,
  };

  return (
    <>
      <PageHeader
        title="交易所"
        art="market"
        actions={
          balance !== null ? (
            <p className="flex h-8 items-center gap-1 rounded-full bg-caramel px-3 font-heading text-sm font-bold text-custard tabular-nums dark:bg-currency-bg dark:text-currency">
              <GemIcon className="size-4" aria-hidden="true" />
              <span className="sr-only">女神石</span>
              {balance.toLocaleString()}
            </p>
          ) : undefined
        }
      />

      <Tabs
        value={tab}
        onValueChange={v =>
          navigate(v === "mine" ? "/trade/my-listings" : "/trade/market", { replace: true })
        }
        className="mb-4"
      >
        <TabsList className="w-full sm:w-80">
          <TabsTrigger value="market" className="min-h-9 flex-1 sm:px-6">
            市場
          </TabsTrigger>
          <TabsTrigger value="mine" className="min-h-9 flex-1 sm:px-6">
            我的掛單
            {summary.data && summary.data.myOpenCount > 0 && (
              <span className="text-xs tabular-nums opacity-70">{summary.data.myOpenCount}</span>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex">
        <Button
          variant="outline"
          onClick={() => open({ post: "sell", characterId: null, listing: null })}
        >
          <TagIcon aria-hidden="true" />
          掛賣角色
        </Button>
        <Button
          variant="outline"
          onClick={() => open({ post: "buy", characterId: null, listing: null })}
        >
          <HandCoinsIcon aria-hidden="true" />
          發收購單
        </Button>
      </div>

      {tab === "market" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,44rem)_minmax(0,20rem)] lg:justify-between lg:items-start lg:gap-x-8">
          <section aria-label="價目板" className="grid gap-3">
            <FilterChips
              label="篩選掛單"
              value={filter}
              onChange={k => patch({ orderType: k === "all" ? null : k })}
              chips={[
                { key: "all", label: "全部" },
                { key: "sell", label: "有人在賣", count: counts.sell },
                { key: "buy", label: "有人收購", count: counts.buy },
              ]}
            />
            {board.loading && <Skeleton className="h-80 rounded-[20px]" />}
            {board.error && <LoadError onRetry={board.reload} />}
            {board.data && board.data.length === 0 && (
              <p className="rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-10 text-center text-sm text-muted-foreground">
                現在沒有人掛單，掛第一張吧。
              </p>
            )}
            {board.data && board.data.length > 0 && (
              <Board rows={board.data} filter={filter} owned={ownedSet} onOpen={openChar} />
            )}
          </section>

          <section aria-labelledby="recent-h" className="grid gap-3 lg:sticky lg:top-24">
            <h2 id="recent-h" className="font-heading text-lg font-black">
              剛成交
            </h2>
            {recent.loading && <Skeleton className="h-48 rounded-[20px]" />}
            {recent.error && <LoadError onRetry={recent.reload} />}
            {recent.data?.length === 0 && (
              <p className="text-sm text-muted-foreground">還沒有成交紀錄。</p>
            )}
            {!!recent.data?.length && (
              <RecentList items={recent.data.slice(0, 8)} onOpen={openChar} />
            )}
          </section>
        </div>
      ) : (
        <>
          {mine.loading && <Skeleton className="h-80 rounded-[20px]" />}
          {mine.error && <LoadError onRetry={mine.reload} />}
          {mine.data && (
            <Mine
              open={mine.data.open}
              closed={mine.data.closed}
              onOpen={id => open({ listing: String(id) })}
              onCancel={setCancel}
            />
          )}
        </>
      )}

      <CharacterSheet
        open={charOpen}
        itemId={shownChar}
        info={
          charRow ? { name: charRow.name, star: charRow.star, headImage: charRow.headImage } : null
        }
        owned={ownedSet && shownChar ? ownedSet.has(shownChar) : null}
        rev={rev}
        onClose={() => close({ characterId: null })}
        onDeal={setDeal}
        onCancel={setCancel}
        onPost={type => open({ post: type })}
      />
      <ListingSheet
        open={listingId !== null}
        id={shownListing}
        rev={rev}
        onClose={() => close({ listing: null })}
        onDeal={setDeal}
        onCancel={setCancel}
        onOpenCharacter={openChar}
      />
      <PostSheet
        open={postOpen}
        type={postType}
        itemId={postItem}
        owned={owned.data}
        ownedError={owned.error}
        onRetry={owned.reload}
        board={board.data}
        summary={summary.data}
        onPick={id => patch({ characterId: id === null ? null : String(id) })}
        onOpenCharacter={openChar}
        onClose={() => close({ post: null, characterId: null })}
        onStale={refresh}
        onDone={message => {
          toast.success(message);
          refresh();
          navigate("/trade/my-listings", { replace: true });
        }}
      />

      <DealDialog
        key={`deal-${deal?.id ?? 0}`}
        deal={deal}
        balance={balance}
        onClose={() => setDeal(null)}
        onDone={done}
        onStale={refresh}
      />
      <CancelDialog
        key={`cancel-${cancel?.id ?? 0}`}
        listing={cancel}
        onClose={() => setCancel(null)}
        onDone={done}
        onStale={refresh}
      />
    </>
  );
}
