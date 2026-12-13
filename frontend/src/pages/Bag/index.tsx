import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CheckIcon, GemIcon, LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type { InventoryRow, PoolCharacter } from "@/types/api";

const GOD_STONE = 999;

const fetchBag = () =>
  Promise.all([
    api.get<InventoryRow[]>("/api/inventory"),
    api.get<PoolCharacter[]>("/api/inventory/pool"),
  ]).then(([inv, pool]) => {
    const owned = inv.data.filter(r => r.itemId !== GOD_STONE);
    const ownedIds = new Set(owned.map(r => r.itemId));
    const missing = pool.data.filter(c => c.itemId !== GOD_STONE && !ownedIds.has(c.itemId));
    return { owned, missing };
  });

// 女神石餘額另外抓：失敗不擋角色列表，也不能顯示成 0
const fetchStones = () =>
  api.get<{ total: number | string }>("/api/inventory/total-god-stone").then(r => {
    const n = Number(r.data.total);
    return Number.isFinite(n) ? n : null;
  });

function Tile({ c, owned }: { c: PoolCharacter; owned: boolean }) {
  return (
    <li className="grid gap-1.5 text-center">
      <span
        className={cn(
          "relative block aspect-square overflow-hidden rounded-2xl border-2",
          owned ? "border-caramel" : "border-dashed border-caramel-soft"
        )}
      >
        <img
          src={c.headImage}
          alt=""
          loading="lazy"
          className={cn("size-full object-cover", !owned && "opacity-45 grayscale")}
        />
        {owned ? (
          <CheckIcon
            className="absolute right-1 bottom-1 size-5 rounded-full bg-cherry p-0.5 text-white"
            aria-hidden="true"
          />
        ) : (
          <LockIcon
            className="absolute inset-0 m-auto size-6 text-on-custard/70"
            aria-hidden="true"
          />
        )}
      </span>
      <span className="truncate text-xs font-bold">{c.name}</span>
    </li>
  );
}

// 轉蛋包包：收集了哪些角色、還缺哪些。只讀，買賣去交易所。
export default function Bag() {
  const bag = useApiData(fetchBag, true, []);
  const stones = useApiData(fetchStones, true, []);
  const [tab, setTab] = useState<"owned" | "missing">("owned");

  useEffect(() => {
    document.title = "轉蛋包包";
  }, []);

  const header = (extra?: React.ReactNode) => (
    <PageHeader
      title="轉蛋包包"
      art="pageBag"
      actions={
        stones.data !== null && stones.data !== undefined ? (
          <p className="flex h-8 items-center gap-1 rounded-full bg-caramel px-3 font-heading text-sm font-bold text-custard dark:bg-currency-bg">
            <GemIcon className="size-4" aria-hidden="true" />
            {stones.data.toLocaleString()}
          </p>
        ) : undefined
      }
    >
      {extra}
    </PageHeader>
  );

  if (bag.loading) {
    return (
      <>
        {header()}
        <Skeleton className="mb-4 h-10 rounded-full" />
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-8">
          {Array.from({ length: 16 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-2xl" />
          ))}
        </div>
      </>
    );
  }
  if (!bag.data) {
    return (
      <>
        {header()}
        <LoadError message="背包載入失敗，請檢查網路後再試一次。" onRetry={bag.reload} />
      </>
    );
  }

  const { owned, missing } = bag.data;
  const total = owned.length + missing.length;
  const list = tab === "owned" ? owned : missing;

  return (
    <>
      {header(
        <>
          已收集{" "}
          <span className="font-heading text-base font-bold text-foreground">{owned.length}</span> /{" "}
          {total}
        </>
      )}
      <Progress
        value={total ? (owned.length / total) * 100 : 0}
        className="mb-4 h-2.5 md:mb-6"
        aria-label={`收集進度 ${owned.length} / ${total}`}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={tab} onValueChange={v => setTab(v as "owned" | "missing")}>
          <TabsList>
            <TabsTrigger value="owned">已取得 {owned.length}</TabsTrigger>
            <TabsTrigger value="missing">未取得 {missing.length}</TabsTrigger>
          </TabsList>
        </Tabs>
        {tab === "owned" && owned.length > 0 && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/trade/sell">掛賣角色</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/trade/market">前往交易所</Link>
            </Button>
          </div>
        )}
      </div>

      {list.length === 0 ? (
        <p className="rounded-[18px] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          {tab === "owned" ? "還沒有任何角色，到群組 #抽 試試手氣" : "已收集全部角色！"}
        </p>
      ) : (
        <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-8">
          {list.map(c => (
            <Tile key={c.itemId} c={c} owned={tab === "owned"} />
          ))}
        </ul>
      )}
    </>
  );
}
