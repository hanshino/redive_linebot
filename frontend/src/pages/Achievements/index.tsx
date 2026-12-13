import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Progress } from "@/components/ui/progress";
import InfoSheet from "@/components/InfoSheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CalendarCheckIcon,
  CircleHelpIcon,
  CrownIcon,
  FlameIcon,
  GiftIcon,
  HandIcon,
  MedalIcon,
  MessageCircleIcon,
  StoreIcon,
  TrophyIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import FilterChips from "@/components/FilterChips";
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
// 圖示照類別給（DB 的 emoji 在各平台長得不一樣，也可能顯示成方框）
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  chat: MessageCircleIcon,
  gacha: GiftIcon,
  janken: HandIcon,
  world_boss: FlameIcon,
  social: UsersIcon,
  subscribe: CrownIcon,
  signin: CalendarCheckIcon,
  race: TrophyIcon,
  market: StoreIcon,
};
const pct = (a: Achievement) =>
  a.target_value > 0 ? Math.min((a.currentValue / a.target_value) * 100, 100) : 0;

function Medal({ a, size = "md" }: { a: Achievement; size?: "md" | "lg" }) {
  const r = rarityOf(a.rarity);
  const Icon = masked(a) ? CircleHelpIcon : (CATEGORY_ICONS[a.category_key] ?? MedalIcon);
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
      <Icon className={size === "md" ? "size-6" : "size-9"} />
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
        "flex h-full w-full flex-col items-center gap-2 rounded-[18px] border-2 bg-card p-3 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50 transition-[transform,background-color] hover:bg-slot active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
        a.isUnlocked ? r.border : "border-caramel-soft"
      )}
    >
      <Medal a={a} />
      <span className="line-clamp-2 min-h-10 font-heading text-sm font-bold">
        {masked(a) ? "???" : a.name}
      </span>
      {a.isUnlocked ? (
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold text-on-rarity", r.bg)}>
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
    <div className="grid gap-4">
      <div className="flex items-center gap-4">
        <Medal a={a} size="lg" />
        <div className="grid gap-1">
          <span
            className={cn(
              "w-fit rounded-full px-2.5 py-0.5 text-xs font-bold text-on-rarity",
              r.bg
            )}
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
// embedded：嵌在收藏頁的「成就」分頁，只看自己、不畫頁首。
export default function Achievements({ embedded = false }: { embedded?: boolean }) {
  const [params] = useSearchParams();
  const { loggedIn, profile } = useLiff();
  const userId = (!embedded && params.get("userId")) || profile?.userId || null;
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
    if (!embedded) document.title = "成就";
  }, [embedded]);

  const rates = useMemo(
    () => new Map((data.data?.stats ?? []).map(s => [s.achievement_id, Number(s.unlock_rate)])),
    [data.data]
  );

  if (!userId && !loggedIn) return <AccessDenied title="登入後就能看到" />;

  if (data.loading) {
    return (
      <>
        {!embedded && <PageHeader title="成就" art="pageAchievements" />}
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
        {!embedded && <PageHeader title="成就" art="pageAchievements" />}
        <LoadError message="無法載入成就資料，請檢查網路後再試一次。" onRetry={data.reload} />
      </>
    );
  }

  const { summary } = data.data;
  const others = !embedded && params.get("userId") && params.get("userId") !== profile?.userId;
  const picked =
    tab === "all"
      ? summary.categories.flatMap(c => c.achievements)
      : (summary.categories.find(c => c.key === tab)?.achievements ?? []);
  // 看自己的：沒解鎖的排前面（快到手的先），已解鎖的放最後；看別人的維持原本順序
  const rank = (a: Achievement) => (a.isUnlocked ? 2 : masked(a) ? 1 : 0);
  const list = others
    ? picked
    : [...picked].sort((x, y) => rank(x) - rank(y) || (rank(x) === 0 ? pct(y) - pct(x) : 0));

  return (
    <>
      {!embedded && (
        <PageHeader
          title={others && summary.profile ? `${summary.profile.displayName} 的成就` : "成就"}
          art="pageAchievements"
        />
      )}
      <div className="mb-4 grid gap-1.5">
        <p className="text-sm text-muted-foreground">
          解鎖了{" "}
          <span className="font-heading text-base font-bold text-foreground">
            {summary.unlocked}
          </span>{" "}
          / {summary.total} 個
        </p>
        <Progress
          value={Math.min(summary.percentage, 100)}
          className="h-2.5"
          aria-label={`完成 ${summary.percentage}%`}
        />
      </div>

      <div className="mb-4">
        <FilterChips
          label="成就分類"
          value={tab}
          onChange={setTab}
          chips={[
            { key: "all", label: "全部" },
            ...summary.categories.map(c => {
              const Icon = CATEGORY_ICONS[c.key] ?? MedalIcon;
              return {
                key: c.key,
                label: (
                  <>
                    <Icon className="size-4" aria-hidden="true" />
                    {c.name}
                  </>
                ),
                count: `${c.unlocked}/${c.total}`,
              };
            }),
          ]}
        />
      </div>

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

      <InfoSheet
        open={open !== null}
        onOpenChange={o => !o && setOpen(null)}
        title={open ? (masked(open) ? "???" : open.name) : ""}
        description="成就詳情"
      >
        {open && <Detail a={open} rate={rates.get(open.id)} />}
      </InfoSheet>
    </>
  );
}
