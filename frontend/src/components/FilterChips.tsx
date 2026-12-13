import { cn } from "@/lib/utils";

export interface Chip<K extends string> {
  key: K;
  label: React.ReactNode;
  count?: React.ReactNode;
}

// 篩選用的小標籤列：跟分頁（Tabs 膠囊）分開長相，選中的填色、其餘只有外框。
export default function FilterChips<K extends string>({
  value,
  onChange,
  chips,
  label,
  onStage = false,
  wrap = false,
}: {
  value: K;
  onChange: (k: K) => void;
  chips: Chip<K>[];
  label: string;
  /** 放在深色舞台底上 */
  onStage?: boolean;
  /** 放在卡片裡：換行而不是橫向捲動 */
  wrap?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={wrap ? undefined : "-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"}
    >
      <div className={wrap ? "flex flex-wrap gap-2" : "flex w-max gap-2"}>
        {chips.map(c => {
          const on = c.key === value;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(c.key)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-bold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted",
                onStage
                  ? on
                    ? "border-custard bg-custard text-on-custard"
                    : "border-stage-foreground/30 text-stage-foreground/80 hover:border-custard hover:text-custard active:bg-stage-foreground/10"
                  : on
                    ? "border-caramel bg-caramel text-custard dark:border-custard dark:bg-custard dark:text-on-custard"
                    : "border-caramel-soft text-muted-foreground hover:border-caramel hover:text-foreground"
              )}
            >
              {c.label}
              {c.count !== undefined && (
                <span className={cn("text-xs tabular-nums", on ? "opacity-80" : "")}>
                  {c.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
