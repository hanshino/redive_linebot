import { useEffect, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import type { Sponsorship, SponsorshipOverview, SponsorshipPage } from "@/types/api";
import PlayerSearch from "./PlayerSearch";
import { frame, LedgerRow, Money } from "./parts";
import ArtSlot from "@/components/ArtSlot";
import { BASE, get, monthLabel } from "./format";

// 贊助帳本：只有擁有者看得到。左邊是帳本封面（總額、待補綁、找玩家），右邊是一行一筆的流水帳。
// 篩選與頁碼放在網址上，從單筆頁返回時停在原處。

const PER_PAGE = 20;

type Filter = "all" | "new" | "history" | "unbound";
const FILTER_PARAMS: Record<Filter, object> = {
  all: {},
  new: { type: "new" },
  history: { type: "history" },
  unbound: { bound: "false" },
};
const isFilter = (v: string | null): v is Filter => !!v && v in FILTER_PARAMS;

function Cover({
  data,
  error,
  onRetry,
  onUnbound,
}: {
  data: SponsorshipOverview | null;
  error: boolean;
  onRetry: () => void;
  onUnbound: () => void;
}) {
  if (error) return <LoadError message="總額載入失敗。" onRetry={onRetry} />;
  if (!data) return <Skeleton className="h-36 rounded-[20px]" />;
  return (
    <section aria-label="總覽" className={cn(frame, "grid gap-3 p-4")}>
      <div>
        <p className="text-sm text-muted-foreground">累計</p>
        <Money value={data.totalAmount} className="text-4xl" />
      </div>
      <dl className="flex gap-6 text-sm">
        <div>
          <dt className="text-muted-foreground">本月</dt>
          <dd>
            <Money value={data.monthAmount} className="text-lg" />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">筆數</dt>
          <dd className="font-heading text-lg font-black tabular-nums">{data.count}</dd>
        </div>
      </dl>
      {data.unboundCount > 0 && (
        <button
          type="button"
          onClick={onUnbound}
          className="flex min-h-11 items-center justify-between rounded-xl border-2 border-dashed border-caramel bg-slot px-3 text-left text-sm font-bold outline-none hover:bg-slot/70 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {data.unboundCount} 筆還沒綁玩家
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </button>
      )}
    </section>
  );
}

// 同一頁內依入帳月份分段
function byMonth(items: Sponsorship[]) {
  const groups: { month: string; items: Sponsorship[] }[] = [];
  for (const s of items) {
    const month = monthLabel(s.receivedAt);
    const last = groups.at(-1);
    if (last?.month === month) last.items.push(s);
    else groups.push({ month, items: [s] });
  }
  return groups;
}

export default function SponsorshipLedger() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter: Filter = isFilter(params.get("filter")) ? (params.get("filter") as Filter) : "all";
  const page = Math.max(1, Number(params.get("page")) || 1);

  useEffect(() => {
    document.title = "贊助帳本";
  }, []);

  const overview = useApiData(() => get<SponsorshipOverview>("/overview"), true, []);
  const list = useApiData(
    () => get<SponsorshipPage>("", { page, perPage: PER_PAGE, ...FILTER_PARAMS[filter] }),
    true,
    [filter, page]
  );

  const go = (next: { filter?: Filter; page?: number }) => {
    const f = next.filter ?? filter;
    const p = next.page ?? 1;
    const q = new URLSearchParams();
    if (f !== "all") q.set("filter", f);
    if (p > 1) q.set("page", String(p));
    setParams(q);
  };

  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PER_PAGE)) : 1;

  let body: ReactNode;
  if (list.loading) body = <Skeleton className="h-80 rounded-[20px]" />;
  else if (list.error) body = <LoadError message="帳本載入失敗。" onRetry={list.reload} />;
  else if (list.data && list.data.items.length === 0)
    body = (
      <p className={cn(frame, "px-4 py-10 text-center text-muted-foreground")}>
        {filter === "all" ? "還沒有任何登記。" : "這個分類沒有紀錄。"}
      </p>
    );
  else if (list.data)
    body = (
      <div className={cn(frame, "overflow-hidden")}>
        {byMonth(list.data.items).map(g => (
          <section key={g.month} aria-label={g.month}>
            <h2 className="border-b border-dashed border-caramel-soft bg-muted/50 px-4 py-1.5 font-heading text-sm font-bold">
              {g.month}
            </h2>
            <ul className="divide-y divide-dashed divide-caramel-soft">
              {g.items.map(s => (
                <li key={s.id}>
                  <LedgerRow s={s} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );

  return (
    <div className="mx-auto grid max-w-xl gap-4 lg:max-w-5xl lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-x-8">
      <header className="flex items-center justify-between gap-3 lg:col-span-2">
        <div className="flex items-center gap-3">
          <ArtSlot
            name="pageSponsorship"
            label={false}
            className="w-16 shrink-0 rounded-2xl md:w-20"
          />
          <h1 className="font-heading text-2xl font-black md:text-3xl">贊助帳本</h1>
        </div>
        <Button asChild>
          <Link to={`${BASE}/new`}>
            <PlusIcon data-icon="inline-start" /> 登記一筆
          </Link>
        </Button>
      </header>

      <aside className="grid gap-4 lg:sticky lg:top-24">
        <Cover
          data={overview.data}
          error={overview.error}
          onRetry={overview.reload}
          onUnbound={() => go({ filter: "unbound" })}
        />
        <section aria-label="找玩家" className="grid gap-2">
          <h2 className="font-heading text-sm font-bold">找玩家</h2>
          <PlayerSearch onPick={p => navigate(`${BASE}/players/${p.id}`)} />
        </section>
      </aside>

      <div className="grid min-w-0 gap-3">
        <FilterChips
          label="篩選"
          value={filter}
          onChange={f => go({ filter: f })}
          chips={[
            { key: "all", label: "全部" },
            { key: "new", label: "新贊助" },
            { key: "history", label: "歷史補登" },
            { key: "unbound", label: "未綁定" },
          ]}
        />
        {body}
        {list.data && pages > 1 && (
          <nav aria-label="翻頁" className="flex items-center justify-between gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>
              <ChevronLeftIcon data-icon="inline-start" /> 上一頁
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              disabled={page >= pages}
              onClick={() => go({ page: page + 1 })}
            >
              下一頁 <ChevronRightIcon data-icon="inline-end" />
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}
