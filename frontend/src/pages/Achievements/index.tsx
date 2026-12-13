import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AccessDenied from "@/components/AccessDenied";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { dateTimeLabel } from "@/lib/date";
import { rarityOf } from "@/lib/rarity";
import { cn } from "@/lib/utils";
import type { Achievement, AchievementStat, AchievementSummary } from "@/types/api";

// 隱藏成就未解鎖時，名稱與圖示都不能露（後端照樣送真名，只能前端遮）
const masked = (a: Achievement) => a.type === "hidden" && !a.isUnlocked;
const pct = (a: Achievement) =>
  a.target_value > 0 ? Math.min((a.currentValue / a.target_value) * 100, 100) : 0;

function Medal({ a, size = "md" }: { a: Achievement; size?: "md" | "lg" }) {
  const r = rarityOf(a.rarity);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border-[3px]",
        size === "md" ? "size-14 text-2xl" : "size-20 text-4xl",
        a.isUnlocked
          ? cn(r.border, "bg-slot")
          : "border-dashed border-caramel-soft bg-muted grayscale",
        !a.isUnlocked && "opacity-60"
      )}
    >
      {masked(a) ? "?" : a.icon || "🏅"}
    </span>
  );
}

function AchievementCard({
  a,
  rate,
  onOpen,
}: {
  a: Achievement;
  rate?: number;
  onOpen: () => void;
}) {
  const r = rarityOf(a.rarity);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex h-full w-full flex-col items-center gap-2 rounded-[18px] border-2 bg-card p-3 text-center transition-[transform,background-color] hover:bg-slot active:scale-[0.98]",
        a.isUnlocked ? r.border : "border-caramel-soft"
      )}
    >
      <Medal a={a} />
      <span className="line-clamp-2 min-h-10 font-heading text-sm font-bold">
        {masked(a) ? "???" : a.name}
      </span>
      {a.isUnlocked ? (
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold text-white", r.bg)}>
          {r.label}
        </span>
      ) : masked(a) ? (
        <span className="text-xs text-muted-foreground">隱藏成就</span>
      ) : (
        <span className="grid w-full gap-1">
          <Progress value={pct(a)} className="h-1.5" />
          <span className="text-xs text-muted-foreground tabular-nums">
            {a.currentValue.toLocaleString()} / {a.target_value.toLocaleString()}
          </span>
        </span>
      )}
      {rate !== undefined && !masked(a) && (
        <span className="mt-auto text-[11px] text-muted-foreground">{rate.toFixed(1)}% 已解鎖</span>
      )}
    </button>
  );
}

function Detail({ a, rate }: { a: Achievement; rate?: number }) {
  const r = rarityOf(a.rarity);
  const hidden = masked(a);
  return (
    <div className="grid gap-4 px-4 pb-6">
      <div className="flex items-center gap-4">
        <Medal a={a} size="lg" />
        <div className="grid gap-1">
          <span
            className={cn("w-fit rounded-full px-2.5 py-0.5 text-xs font-bold text-white", r.bg)}
          >
            {r.label}
          </span>
          <span className="text-sm text-muted-foreground">
            {a.isUnlocked ? "已解鎖" : hidden ? "隱藏成就" : "未解鎖"}
          </span>
        </div>
      </div>
      {a.description ? (
        <div className="rounded-xl bg-slot px-3 py-2.5">
          <p className="text-xs text-muted-foreground">解鎖條件</p>
          <p className="font-heading font-bold">{a.description}</p>
        </div>
      ) : (
        <p className="rounded-xl border-2 border-dashed border-caramel-soft px-3 py-2.5 text-sm text-muted-foreground">
          {hidden ? "這個成就尚未公開，解鎖後會顯示名稱與條件。" : "達成後才會公開解鎖條件。"}
        </p>
      )}
      {!a.isUnlocked && !hidden && a.target_value > 0 && (
        <div className="grid gap-1">
          <div className="flex justify-between text-sm">
            <span>目前進度</span>
            <span className="tabular-nums">
              {a.currentValue.toLocaleString()} / {a.target_value.toLocaleString()}
            </span>
          </div>
          <Progress value={pct(a)} />
        </div>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {a.unlockedAt && (
          <>
            <dt className="text-muted-foreground">解鎖時間</dt>
            <dd className="text-right">{dateTimeLabel(a.unlockedAt)}</dd>
          </>
        )}
        {a.reward_stones > 0 && (
          <>
            <dt className="text-muted-foreground">獎勵</dt>
            <dd className="text-right font-heading font-bold">
              {a.reward_stones.toLocaleString()} 女神石
            </dd>
          </>
        )}
        {rate !== undefined && !hidden && (
          <>
            <dt className="text-muted-foreground">全服解鎖率</dt>
            <dd className="text-right">{rate.toFixed(1)}% 的人已解鎖</dd>
          </>
        )}
      </dl>
    </div>
  );
}

// 成就：可以看自己的，也能用 ?userId= 看別人的（後端不需登入）。
export default function Achievements() {
  const [params] = useSearchParams();
  const { loggedIn, profile } = useLiff();
  const userId = params.get("userId") || profile?.userId || null;
  const [tab, setTab] = useState("all");
  const [open, setOpen] = useState<Achievement | null>(null);

  const data = useApiData(
    () =>
      Promise.all([
        api.get<AchievementSummary>(`/api/achievements/user/${encodeURIComponent(userId ?? "")}`),
        api.get<AchievementStat[]>("/api/achievements/stats"),
      ]).then(([s, st]) => ({ summary: s.data, stats: st.data })),
    Boolean(userId),
    [userId]
  );

  useEffect(() => {
    document.title = "成就";
  }, []);

  const rates = useMemo(
    () => new Map((data.data?.stats ?? []).map(s => [s.achievement_id, Number(s.unlock_rate)])),
    [data.data]
  );

  if (!userId && !loggedIn) return <AccessDenied title="登入後就能看到" />;

  if (data.loading) {
    return (
      <>
        <PageHeader title="成就" art="pageAchievements" />
        <Skeleton className="mb-4 h-10 rounded-full" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-44 rounded-[18px]" />
          ))}
        </div>
      </>
    );
  }
  if (!data.data) {
    return (
      <>
        <PageHeader title="成就" art="pageAchievements" />
        <LoadError message="無法載入成就資料，請檢查網路後再試一次。" onRetry={data.reload} />
      </>
    );
  }

  const { summary } = data.data;
  const others = params.get("userId") && params.get("userId") !== profile?.userId;
  const list =
    tab === "all"
      ? summary.categories.flatMap(c => c.achievements)
      : (summary.categories.find(c => c.key === tab)?.achievements ?? []);

  return (
    <>
      <PageHeader
        title={others && summary.profile ? `${summary.profile.displayName} 的成就` : "成就"}
        art="pageAchievements"
      >
        <span className="font-heading text-base font-bold text-foreground">
          {summary.unlocked} / {summary.total}
        </span>{" "}
        已解鎖
      </PageHeader>
      <Progress
        value={Math.min(summary.percentage, 100)}
        className="mb-4 h-2.5 md:mb-6"
        aria-label={`完成 ${summary.percentage}%`}
      />

      <Tabs value={tab} onValueChange={setTab} className="mb-4">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="w-max">
            <TabsTrigger value="all">全部</TabsTrigger>
            {summary.categories.map(c => (
              <TabsTrigger key={c.key} value={c.key}>
                <span aria-hidden="true">{c.icon}</span> {c.name}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {c.unlocked}/{c.total}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </Tabs>

      {list.length === 0 ? (
        <p className="rounded-[18px] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          這個分類還沒有成就
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3 lg:grid-cols-5">
          {list.map(a => (
            <li key={a.id}>
              <AchievementCard a={a} rate={rates.get(a.id)} onOpen={() => setOpen(a)} />
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open !== null} onOpenChange={o => !o && setOpen(null)}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-lg rounded-t-[24px] border-2 border-b-0 border-caramel"
        >
          {open && (
            <>
              <SheetHeader>
                <SheetTitle className="font-heading text-xl">
                  {masked(open) ? "???" : open.name}
                </SheetTitle>
                <SheetDescription className="sr-only">成就詳情</SheetDescription>
              </SheetHeader>
              <Detail a={open} rate={rates.get(open.id)} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
