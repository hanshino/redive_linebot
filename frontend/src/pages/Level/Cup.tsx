import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { errorText } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { WeatherToday, XpSummary } from "@/types/api";
import { weatherEffectTexts } from "./meta";

// 今天的杯子：原始經驗倒進杯子，杯上兩條虛線是遞減的分界（第一階滿速、第二階 3 成、第三階 3%）。

const PROTECT_ERRORS: Record<string, string> = {
  INSUFFICIENT_STONE: "女神石不夠。",
  ALREADY_PROTECTED: "你今天已經買過防護了。",
  NO_PROTECTION: "今天的天氣沒有防護可買。",
  DISABLED: "目前不能買防護。",
};

function tierLine(t: XpSummary["today"]) {
  if (t.tier === 1)
    return `還在滿速，再 ${(t.tier1_upper - t.raw_exp).toLocaleString()} 原始經驗會降到 3 成`;
  if (t.tier === 2)
    return `過了第一條線，每句只算 3 成；再 ${(t.tier2_upper - t.raw_exp).toLocaleString()} 會降到 3%`;
  return "過了第二條線，每句只算 3%，明天 0 點重來";
}

interface Props {
  t: XpSummary["today"];
  weather: WeatherToday | null;
  onWeatherChanged: () => void;
}

export default function Cup({ t, weather, onWeatherChanged }: Props) {
  const capacity = t.tier2_upper * 1.3;
  const fill = Math.min(1, t.raw_exp / capacity);
  const over = t.raw_exp > capacity;
  const alchemy = t.alchemy_exp > 0;

  return (
    <section aria-labelledby="cup-h" className="rounded-3xl bg-card p-4 text-card-foreground">
      <div className="flex items-end gap-4">
        <div
          aria-hidden="true"
          className="relative h-36 w-20 shrink-0 overflow-hidden rounded-b-[24px] border-[3px] border-t-0 border-caramel bg-background"
        >
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-b from-custard to-[color-mix(in_srgb,var(--custard),var(--currency)_30%)]"
            style={{ height: `${fill * 100}%` }}
          />
          {[t.tier1_upper, t.tier2_upper].map(v => (
            <div
              key={v}
              className="absolute inset-x-0 border-t-2 border-dashed border-caramel/70"
              style={{ bottom: `${(v / capacity) * 100}%` }}
            />
          ))}
          {over && <div className="absolute inset-x-0 top-0 h-1.5 bg-cherry/70" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="cup-h" className="font-heading font-black">
            今天的杯子
          </h2>
          {alchemy ? (
            <p className="font-heading text-3xl font-black tabular-nums">
              ◆{t.alchemy_stones.toLocaleString()}
              <small className="ml-1 text-sm font-bold text-muted-foreground">女神石</small>
            </p>
          ) : (
            <p className="font-heading text-3xl font-black tabular-nums">
              {t.effective_exp.toLocaleString()}
              <small className="ml-1 text-sm font-bold text-muted-foreground">XP 實得</small>
            </p>
          )}
          <p className="text-sm">{tierLine(t)}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            原始 {t.raw_exp.toLocaleString()}，{t.msg_count.toLocaleString()} 句。虛線在{" "}
            {t.tier1_upper.toLocaleString()} 和 {t.tier2_upper.toLocaleString()}
          </p>
          {alchemy && (
            <p className="mt-1 text-xs text-muted-foreground">
              鍊金之霧：今天的經驗換成女神石，不算進等級
            </p>
          )}
        </div>
      </div>
      {weather?.weather && <WeatherRow w={weather} onChanged={onWeatherChanged} />}
    </section>
  );
}

function WeatherRow({ w, onChanged }: { w: WeatherToday; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const weather = w.weather!;
  const debuff = weather.category === "debuff";
  const effects = weatherEffectTexts(weather.effects);
  const canBuy = debuff && !w.protection && w.purchase_enabled && weather.protection_name;

  const buy = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/me/chat-weather/protection/purchase");
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(errorText(err, PROTECT_ERRORS, "購買失敗，請稍後再試。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t-2 border-dashed border-caramel-soft pt-3 text-sm">
      <span className="font-heading font-black">{weather.name}</span>
      {w.protection ? (
        <span className="text-success">已用{w.protection.protection_name}抵銷</span>
      ) : (
        effects.length > 0 && (
          <span className={cn(debuff ? "text-cherry" : "text-success")}>{effects.join("，")}</span>
        )
      )}
      {canBuy && (
        <Button
          variant="outline"
          className="ml-auto min-h-11"
          onClick={() => (setError(null), setOpen(true))}
        >
          ◆{weather.protection_cost} 買{weather.protection_name}
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`買${weather.protection_name}？`}
        description={`花 ${weather.protection_cost} 女神石抵銷今天的${weather.name}，只對買了之後說的話有效。`}
        confirmText="購買"
        onConfirm={buy}
        busy={busy}
        error={error}
      >
        <p className="text-sm text-muted-foreground tabular-nums">
          女神石餘額 ◆{w.god_stone_balance.toLocaleString()}
        </p>
      </ConfirmDialog>
    </div>
  );
}
