import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { errorText } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { WeatherToday, XpSummary } from "@/types/api";
import { weatherEffectTexts } from "./meta";

// 今天的杯子：原始經驗倒進布丁杯。三層是三段遞減（濃卡士達滿速、淡卡士達 3 成、奶泡 3%），
// 杯底一層焦糖；超過杯子容量就從杯口溢出來。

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
  const alchemy = t.alchemy_exp > 0;

  return (
    <section aria-labelledby="cup-h" className="rounded-3xl bg-card p-4 text-card-foreground">
      <div className="flex items-end gap-3">
        <PuddingCup t={t} />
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
            原始 {t.raw_exp.toLocaleString()}，{t.msg_count.toLocaleString()} 句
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

// 杯子容量取第二條線再多 3 成，讓第三層有空間顯示
function PuddingCup({ t }: { t: XpSummary["today"] }) {
  const capacity = t.tier2_upper * 1.3;
  const fill = Math.min(1, t.raw_exp / capacity);
  const over = t.raw_exp > capacity;
  const lines = [t.tier1_upper / capacity, t.tier2_upper / capacity];
  const layers = [
    {
      from: 0,
      to: lines[0],
      cls: "bg-[color-mix(in_oklab,var(--custard),var(--currency)_38%)]",
      label: "滿速",
    },
    { from: lines[0], to: lines[1], cls: "bg-custard", label: "3 成" },
    {
      from: lines[1],
      to: 1,
      cls: "bg-[color-mix(in_oklab,var(--custard)_35%,var(--background))]",
      label: "3%",
    },
  ];
  const ease = [0.22, 1, 0.36, 1] as const;
  // MotionConfig 的 reducedMotion 只關 transform，clipPath 要自己關
  const still = useReducedMotion();

  return (
    <div aria-hidden="true" className="flex shrink-0 items-stretch gap-1.5">
      <div className="relative h-44 w-24">
        {/* 溢出來的奶泡 */}
        {over && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9, duration: 0.4 }}
            className="absolute -top-2 -right-1 -left-1 z-10 h-4 rounded-full bg-[color-mix(in_oklab,var(--custard)_35%,var(--background))]"
          />
        )}
        {/* 液體鋪滿整個杯子、杯框疊在上面蓋住邊緣，液體和杯壁之間才不會透出縫 */}
        <div className="absolute inset-0 overflow-hidden rounded-t-md rounded-b-[28px] bg-background">
          <motion.div
            className="absolute inset-0"
            initial={still ? false : { clipPath: "inset(100% 0 0 0)" }}
            animate={{ clipPath: `inset(${(1 - fill) * 100}% 0 0 0)` }}
            transition={{ duration: 0.9, ease }}
          >
            {layers.map(l => (
              <div
                key={l.label}
                className={cn("absolute inset-x-0", l.cls)}
                style={{ bottom: `${l.from * 100}%`, height: `${(l.to - l.from) * 100}%` }}
              />
            ))}
            {/* 杯底焦糖 */}
            <div className="absolute inset-x-0 bottom-0 h-3 bg-caramel" />
          </motion.div>
          {/* 液面的浪：杯子空的顏色畫成波浪，壓在液面上一直往左流；減少動態時停住 */}
          {fill > 0.02 && !over && (
            <div
              className="absolute inset-x-0 h-2"
              style={{ bottom: `calc(${fill * 100}% - 4px)` }}
            >
              {[
                { d: 2.6, o: "opacity-100", y: 0 },
                { d: 4.2, o: "opacity-50", y: 1 },
              ].map(w => (
                <motion.svg
                  key={w.d}
                  viewBox="0 0 200 8"
                  preserveAspectRatio="none"
                  className={cn("absolute top-0 left-0 h-full w-[200%] fill-background", w.o)}
                  style={{ top: w.y }}
                  animate={still ? undefined : { x: ["0%", "-50%"] }}
                  transition={{ duration: w.d, ease: "linear", repeat: Infinity }}
                >
                  <path d="M0 4 Q25 0 50 4 T100 4 T150 4 T200 4 V0 H0 Z" />
                </motion.svg>
              ))}
            </div>
          )}
          {lines.map(v => (
            <div
              key={v}
              className="absolute inset-x-0 border-t-2 border-dashed border-caramel/45"
              style={{ bottom: `${v * 100}%` }}
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-0 rounded-t-md rounded-b-[28px] border-[3px] border-t-0 border-caramel" />
      </div>
      {/* 每一層的名字標在杯子旁邊 */}
      <div className="relative w-8 text-[11px] leading-none font-bold text-muted-foreground">
        {layers.map(l => (
          <span
            key={l.label}
            className="absolute left-0 -translate-y-1/2 whitespace-nowrap"
            style={{ bottom: `${((l.from + l.to) / 2) * 100}%` }}
          >
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
