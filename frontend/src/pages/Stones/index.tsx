import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { signedStones, stones } from "@/lib/format";
import type { StoneCategory, StoneMonth, StoneOverview } from "@/types/api";
import Entries from "./Entries";
import MonthStrip from "./MonthStrip";
import { monthLabel } from "./format";

const ALL = "all";

function Month({
  month,
  past,
  category,
  onCategory,
}: {
  month: StoneMonth;
  /** 已經過完的月份才有月底餘額 */
  past: boolean;
  category: string | null;
  onCategory: (key: string | null) => void;
}) {
  // 分類抓不到就不顯示篩選，明細照看
  const categories = useApiData(
    () => api.get<StoneCategory[]>(`/api/me/stones/${month.month}/categories`).then(r => r.data),
    true,
    [month.month]
  );
  const net = month.income - month.spent;

  return (
    <section aria-labelledby="month-heading" className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h2 id="month-heading" className="text-xl font-black">
          {monthLabel(month.month)}
        </h2>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">存入</dt>
            <dd className="font-heading font-bold">{stones(month.income)}</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">支出</dt>
            <dd className="font-heading font-bold">{stones(month.spent)}</dd>
          </div>
          {past && (
            <div className="flex items-baseline gap-1.5">
              <dt className="text-muted-foreground">月底</dt>
              <dd className="font-heading font-bold">{stones(month.balance)}</dd>
            </div>
          )}
        </dl>
      </div>
      {categories.loading && <Skeleton className="h-9 rounded-full" />}
      {categories.data && categories.data.length > 0 && (
        <FilterChips
          label="分類"
          value={category ?? ALL}
          onChange={k => onCategory(k === ALL ? null : k)}
          chips={[
            { key: ALL, label: "全部", count: signedStones(net) },
            ...categories.data.map(c => ({
              key: c.key,
              label: c.label,
              count: signedStones(c.net),
            })),
          ]}
        />
      )}
      <Entries key={`${month.month}:${category}`} month={month.month} category={category} />
    </section>
  );
}

// 女神石帳本：上面是每個月底的餘額，選一個月，下面就是那個月的存摺。
// 月份和分類放在網址上，返回時停在原處。
export default function Stones() {
  const [params, setParams] = useSearchParams();
  const overview = useApiData(
    () => api.get<StoneOverview>("/api/me/stones").then(r => r.data),
    true,
    []
  );

  useEffect(() => {
    document.title = "女神石帳本";
  }, []);

  const months = overview.data?.months ?? [];
  const selected = months.find(m => m.month === params.get("month")) ?? months.at(-1);
  const go = (month: string, category: string | null) =>
    setParams({ month, ...(category && { category }) }, { replace: true });

  return (
    <div className="mx-auto max-w-xl lg:max-w-4xl">
      <PageHeader title="女神石帳本" art="pageSponsorship" />
      {overview.loading && (
        <div className="grid gap-6">
          <Skeleton className="h-64 rounded-[20px]" />
          <Skeleton className="h-96 rounded-[20px]" />
        </div>
      )}
      {overview.error && <LoadError message="帳本載入失敗。" onRetry={overview.reload} />}
      {overview.data && !selected && (
        <p className="rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-10 text-center text-muted-foreground">
          還沒有女神石進出
        </p>
      )}
      {overview.data && selected && (
        <div className="grid gap-6">
          <section
            aria-label="餘額"
            className="grid min-w-0 gap-3 rounded-[20px] border-2 border-caramel bg-card p-4"
          >
            <p>
              <span className="block text-sm text-muted-foreground">現在有</span>
              <span className="font-heading text-4xl font-black text-currency tabular-nums">
                {stones(overview.data.balance)}
              </span>
            </p>
            <MonthStrip
              months={months}
              value={selected.month}
              onChange={m => go(m, params.get("category"))}
            />
          </section>
          <Month
            month={selected}
            past={selected !== months.at(-1)}
            category={params.get("category")}
            onCategory={c => go(selected.month, c)}
          />
        </div>
      )}
    </div>
  );
}
