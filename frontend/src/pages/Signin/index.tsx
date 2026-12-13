import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmDialog from "@/components/ConfirmDialog";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import StatTile from "@/components/StatTile";
import Stamp from "@/components/Stamp";
import { monthCells, STAMP_LABEL, type StampStatus } from "@/lib/stamps";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { dayLabel, weekdayOf, WEEKDAYS } from "@/lib/date";
import { apiError, errorText } from "@/lib/errors";
import { rarityOf } from "@/lib/rarity";
import { cn } from "@/lib/utils";
import type { MakeupResponse, SigninMonth, UnlockedAchievement } from "@/types/api";

const fetchCalendar = () => api.get<SigninMonth>("/api/me/signins").then(r => r.data);

const MAKEUP_ERRORS: Record<string, string> = {
  INVALID_DATE: "日期格式不正確。",
  NOT_CURRENT_MONTH: "只能補簽本月的日期。",
  DATE_NOT_PAST: "只能補簽已經過去的日期。",
  INSUFFICIENT_STONES: "女神石不足，無法補簽。",
};

const LEGEND: { status: StampStatus; label: string }[] = [
  { status: "signed", label: "已簽到" },
  { status: "makeup", label: "補簽" },
  { status: "missed", label: "可補簽" },
  { status: "today", label: "今天" },
];

function announceUnlocks(list: UnlockedAchievement[], date: string) {
  if (list.length === 0) {
    toast.success(`已補簽 ${dayLabel(date)}`);
    return;
  }
  toast.success(`補簽成功，解鎖 ${list.length} 項成就！`, {
    duration: Math.min(4500 + 1800 * list.length, 10000),
    description: (
      <ul className="mt-1 grid gap-1">
        {list.map(a => (
          <li key={a.id} className="flex items-center gap-2">
            <span aria-hidden="true">{a.icon ?? "🏅"}</span>
            <span className="font-bold">{a.name}</span>
            <span className={cn("text-xs", rarityOf(a.rarity).text)}>
              {rarityOf(a.rarity).label}
            </span>
            {a.reward_stones > 0 && <span className="text-xs">+{a.reward_stones} 女神石</span>}
          </li>
        ))}
      </ul>
    ),
  });
}

// 簽到月曆：簽到只能在群組打 #抽，這頁看本月狀態、補簽過去的日子。
export default function Signin() {
  const calendar = useApiData(fetchCalendar, true, []);
  // 補簽成功後直接用回應覆蓋，不再重抓
  const [override, setOverride] = useState<SigninMonth | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [freshDate, setFreshDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = "簽到月曆";
  }, []);

  const d = override ?? calendar.data;
  const title = d ? `${Number(d.month.slice(5, 7))}月簽到` : "簽到月曆";

  if (calendar.loading && !d) {
    return (
      <>
        <PageHeader title={title} art="pageSignin" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} className="h-17 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-4 h-96 rounded-[20px]" />
      </>
    );
  }
  if (!d) {
    return (
      <>
        <PageHeader title={title} art="pageSignin" />
        <LoadError message="載入簽到資料失敗，請檢查網路後再試一次。" onRetry={calendar.reload} />
      </>
    );
  }

  const cells = monthCells(d);
  const signedToday = d.entries.some(e => e.date === d.today);
  const affordable = d.godStoneBalance >= d.makeupCost;
  const lead = weekdayOf(`${d.month}-01`);

  const open = (date: string) => {
    setError(null);
    setTarget(date);
  };

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post<MakeupResponse>("/api/me/signins/makeup", { date: target });
      setOverride(data);
      setFreshDate(target);
      setTarget(null);
      announceUnlocks(data.unlocked, target);
    } catch (err) {
      if (apiError(err).code === "ALREADY_SIGNED") {
        setTarget(null);
        setOverride(null);
        toast.warning("這天已經簽到了，已為你重新整理。");
        calendar.reload();
      } else {
        setError(errorText(err, MAKEUP_ERRORS, "補簽失敗，請稍後再試。"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={title} art="pageSignin">
        {d.stats.fullMonth ? (
          <span className="font-heading font-bold text-cherry">本月全勤</span>
        ) : signedToday ? (
          "今天的章蓋好了"
        ) : null}
      </PageHeader>

      <div className="grid max-w-4xl gap-4 md:grid-cols-[minmax(0,1fr)_260px] md:items-start md:gap-6">
        <section
          aria-labelledby="calendar-heading"
          className="rounded-[20px] border-2 border-caramel bg-card p-4 md:p-5"
        >
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="calendar-heading" className="text-xl font-bold">
              {d.month.replace("-", " / ")}
            </h2>
            <p className="text-sm text-muted-foreground">
              補簽一次 {d.makeupCost.toLocaleString()} 女神石
            </p>
          </div>

          {!signedToday && (
            <p className="mb-3 rounded-xl border-2 border-dashed border-caramel bg-slot px-3 py-2.5 font-heading font-bold">
              到群組輸入 <span className="font-black text-cherry">#抽</span> 蓋今天的章
            </p>
          )}

          <div className="grid grid-cols-7 gap-1.5 md:gap-2">
            {WEEKDAYS.map(w => (
              <div
                key={w}
                aria-hidden="true"
                className="pb-1 text-center text-xs font-bold text-muted-foreground"
              >
                {w}
              </div>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <div key={`lead-${i}`} aria-hidden="true" />
            ))}
            {cells.map(c =>
              c.status === "missed" ? (
                <Stamp
                  key={c.day}
                  as="button"
                  day={c.day}
                  status={c.status}
                  onClick={() => open(c.date)}
                  aria-label={`${dayLabel(c.date)}，沒簽到，點擊補簽`}
                  className="cursor-pointer border-dashed transition-colors hover:border-currency hover:bg-slot hover:text-currency focus-visible:outline-2 focus-visible:outline-ring"
                />
              ) : (
                <Stamp
                  key={c.day}
                  as="span"
                  role="img"
                  day={c.day}
                  status={c.status}
                  fresh={c.date === freshDate}
                  aria-label={`${dayLabel(c.date)}${STAMP_LABEL[c.status] ? `，${STAMP_LABEL[c.status]}` : ""}`}
                />
              )
            )}
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            {LEGEND.map(l => (
              <li key={l.status} className="flex items-center gap-1.5">
                <Stamp
                  as="span"
                  day={0}
                  status={l.status}
                  aria-hidden="true"
                  className={cn("size-5 text-[9px]", l.status === "missed" && "border-dashed")}
                />
                {l.label}
              </li>
            ))}
          </ul>
        </section>

        <aside className="grid grid-cols-2 gap-2 md:grid-cols-1">
          <StatTile label="連續簽到" value={d.stats.streak} unit="天" />
          <StatTile label="累計簽到" value={d.stats.total} unit="天" />
          <StatTile label="本月" value={`${d.stats.monthCount} / ${d.daysInMonth}`} />
          <StatTile label="女神石" value={d.godStoneBalance.toLocaleString()} />
          {!affordable && cells.some(c => c.status === "missed") && (
            <p className="col-span-2 rounded-xl bg-muted px-3 py-2 text-sm md:col-span-1">
              補簽一次要 {d.makeupCost.toLocaleString()} 女神石，目前還差{" "}
              {(d.makeupCost - d.godStoneBalance).toLocaleString()}。
            </p>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={o => !o && setTarget(null)}
        title={target ? `補簽 ${dayLabel(target)}？` : ""}
        description="不會補發當天的每日轉蛋。"
        confirmText="確定補簽"
        onConfirm={submit}
        busy={busy}
        disabled={!affordable}
        error={error ?? (!affordable ? "女神石不足，無法補簽。" : null)}
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-slot px-4 py-3 text-sm">
          <dt className="text-muted-foreground">花費</dt>
          <dd className="text-right font-heading font-bold">
            {d.makeupCost.toLocaleString()} 女神石
          </dd>
          <dt className="text-muted-foreground">補簽後餘額</dt>
          <dd
            className={cn("text-right font-heading font-bold", !affordable && "text-destructive")}
          >
            {Math.max(d.godStoneBalance - d.makeupCost, 0).toLocaleString()}
          </dd>
        </dl>
      </ConfirmDialog>
    </>
  );
}
