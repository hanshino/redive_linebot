import { useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Medal } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Stamp from "@/components/Stamp";
import { monthCells, STAMP_LABEL } from "@/lib/stamps";
import api from "@/lib/api";
import { dayLabel, weekdayOf, WEEKDAYS } from "@/lib/date";
import { apiError, errorText } from "@/lib/errors";
import { rarityOf } from "@/lib/rarity";
import { cn } from "@/lib/utils";
import type { MakeupResponse, SigninMonth, UnlockedAchievement } from "@/types/api";

const MAKEUP_ERRORS: Record<string, string> = {
  INVALID_DATE: "日期格式不正確。",
  NOT_CURRENT_MONTH: "只能補簽本月的日期。",
  DATE_NOT_PAST: "只能補簽已經過去的日期。",
  INSUFFICIENT_STONES: "女神石不足，無法補簽。",
};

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
            {a.icon ? (
              <span aria-hidden="true">{a.icon}</span>
            ) : (
              <Medal aria-hidden="true" className="size-4" />
            )}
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

/** 小票底部的集點聯預覽：一排小章，整條是按鈕 */
export function StampStrip({
  d,
  onOpen,
  freshToday,
}: {
  d: SigninMonth;
  onOpen: () => void;
  freshToday?: boolean;
}) {
  const cells = monthCells(d);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative -mx-4 mt-3 block w-[calc(100%+2rem)] border-t-2 border-dashed border-caramel-soft bg-slot/40 px-4 pt-3 pb-4 text-left transition-colors hover:bg-slot active:bg-slot/80 before:absolute before:-top-2.5 before:-left-2.5 before:size-5 before:rounded-full before:bg-stage after:absolute after:-top-2.5 after:-right-2.5 after:size-5 after:rounded-full after:bg-stage"
    >
      <span className="flex items-baseline justify-between font-heading text-sm font-bold">
        {Number(d.month.slice(5, 7))} 月集點聯
        <span className="font-sans text-xs font-normal text-muted-foreground">
          <span className="flex items-center gap-0.5">
            連續 {d.stats.streak} 天
            <ChevronRight aria-hidden="true" className="size-4" />
          </span>
        </span>
      </span>
      <span className="mt-2 grid grid-cols-11 gap-1" aria-hidden="true">
        {cells.map(c => (
          <Stamp
            key={c.day}
            as="span"
            day={c.day}
            status={c.status}
            fresh={freshToday && c.date === d.today}
            className="border-[1.5px] text-[8px]! font-bold"
          />
        ))}
      </span>
    </button>
  );
}

// 完整月曆＋補簽。手機在底部抽屜裡，桌機直接放右欄。
export default function StampCalendar({
  d,
  onChange,
}: {
  d: SigninMonth;
  onChange: (next: SigninMonth) => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [freshDate, setFreshDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cells = monthCells(d);
  const affordable = d.godStoneBalance >= d.makeupCost;
  const lead = weekdayOf(`${d.month}-01`);

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post<MakeupResponse>("/api/me/signins/makeup", { date: target });
      onChange(data);
      setFreshDate(target);
      setTarget(null);
      announceUnlocks(data.unlocked, target);
    } catch (err) {
      if (apiError(err).code === "ALREADY_SIGNED") {
        setTarget(null);
        toast.warning("這天已經簽到了，重新整理頁面就會看到。");
      } else {
        setError(errorText(err, MAKEUP_ERRORS, "補簽失敗，請稍後再試。"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-7 gap-1.5">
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
              onClick={() => {
                setError(null);
                setTarget(c.date);
              }}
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
      <p className="mt-3 text-xs text-muted-foreground">
        本月 {d.stats.monthCount} / {d.daysInMonth} 天，累計 {d.stats.total} 天
      </p>
      {cells.some(c => c.status === "missed") && (
        <p className="text-xs text-muted-foreground">
          點虛線的日子補簽，一次 ◆{d.makeupCost.toLocaleString()}
        </p>
      )}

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
            {affordable ? (d.godStoneBalance - d.makeupCost).toLocaleString() : "不夠"}
          </dd>
        </dl>
      </ConfirmDialog>
    </>
  );
}
