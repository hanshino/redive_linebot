import { Link } from "react-router";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import { cn } from "@/lib/utils";
import type { ApiData } from "@/hooks/useApiData";
import type { SigninMonth, WorldBossMe } from "@/types/api";

interface Item {
  key: string;
  label: string;
  value: string;
  done: boolean;
  to: string;
}

// 今日點單：一行一件事，沒做完的排前面，下一件要做的那行亮起。
// 只列有真資料撐腰的項目：簽到、世界王今日額度（沒開季就不列）。
function buildItems(signins: SigninMonth, boss: WorldBossMe | null): Item[] {
  const signed = Boolean(signins.entries?.some(e => e.date === signins.today));
  const items: Item[] = [
    {
      key: "signin",
      label: "每日簽到",
      value: signed ? "已蓋章" : "#抽",
      done: signed,
      to: "/signin",
    },
  ];
  const daily = boss?.current?.daily;
  if (daily) {
    const left = Number(daily.remaining) || 0;
    items.push({
      key: "worldboss",
      label: "世界王出刀",
      value: left > 0 ? `剩 ${left}` : "完成",
      done: left <= 0,
      to: "/worldboss",
    });
  }
  return items.sort((a, b) => Number(a.done) - Number(b.done));
}

interface Props {
  signins: ApiData<SigninMonth>;
  boss: ApiData<WorldBossMe>;
}

export default function OrderSlip({ signins, boss }: Props) {
  const loading = signins.loading || boss.loading;
  const error = signins.error || boss.error;
  const items = !loading && !error && signins.data ? buildItems(signins.data, boss.data) : [];
  const next = items.find(i => !i.done)?.key;

  return (
    <section
      aria-labelledby="order-heading"
      className="rounded-t-md rounded-b-2xl border-2 border-t-0 border-caramel bg-card bg-[radial-gradient(circle_at_6px_0,var(--background)_4px,transparent_4.5px)] bg-size-[12px_8px] bg-repeat-x pt-3 pb-1"
    >
      <h2 id="order-heading" className="px-4 pb-1 text-xl font-bold">
        今日點單
      </h2>
      {loading ? (
        <div className="grid gap-2 px-4 pb-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : error ? (
        <div className="px-4 pb-3">
          <LoadError
            message="今日點單載入失敗，請稍後再試。"
            onRetry={() => {
              if (signins.error) signins.reload();
              if (boss.error) boss.reload();
            }}
          />
        </div>
      ) : (
        <ul>
          {items.map(item => {
            const lit = item.key === next;
            return (
              <li key={item.key}>
                <Link
                  to={item.to}
                  className={cn(
                    "flex min-h-12 items-center justify-between gap-2 border-t border-dashed border-caramel-soft px-4",
                    lit ? "bg-slot font-bold" : "hover:bg-muted",
                    item.done && "text-muted-foreground"
                  )}
                >
                  <span className="flex items-center gap-2">
                    {item.done && <CheckIcon className="size-4" aria-hidden="true" />}
                    {item.label}
                  </span>
                  <span
                    className={cn("flex items-center font-heading font-bold", lit && "text-cherry")}
                  >
                    {item.value}
                    <ChevronRightIcon className="size-5 opacity-60" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
