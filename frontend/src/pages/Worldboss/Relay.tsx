import { FlagIcon, ScrollTextIcon } from "lucide-react";
import { dateTimeLabel } from "@/lib/date";
import type { WorldBossMe } from "@/types/api";
import { EFFECT_NAME, fmt } from "./meta";

type Effects = NonNullable<WorldBossMe["current"]>["effects"];

const ICON = { banner: FlagIcon, seal: ScrollTextIcon };

// 接力：我留下的效果被誰接走、我接到誰的。各列只放最近 50 筆（後端上限）。
export default function Relay({ effects }: { effects: Effects }) {
  const { left, taken } = effects;
  return (
    <div className="grid gap-5">
      <section aria-labelledby="relay-left" className="grid gap-2">
        <h3 id="relay-left" className="font-heading font-black">
          我留下的
        </h3>
        {left.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            這季還沒留下過。冒險者會留鼓舞旗，法師會留封印。
          </p>
        ) : (
          <ul className="grid">
            {left.map(e => {
              const Icon = ICON[e.type] ?? FlagIcon;
              const who = e.consumedBy ? (e.consumedBy.displayName ?? "冒險者") : null;
              return (
                <li
                  key={e.effectId}
                  className="flex items-center gap-3 border-b-2 border-dashed border-caramel-soft py-2 text-sm last:border-0"
                >
                  <Icon className="size-4 shrink-0 text-currency" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      {EFFECT_NAME[e.type]} {fmt(e.value)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {e.createdAt ? dateTimeLabel(e.createdAt) : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {who ? (
                      <b className="font-bold">{who} 接走</b>
                    ) : e.expired ? (
                      <span className="text-muted-foreground">王倒了，沒人接</span>
                    ) : (
                      <span className="text-muted-foreground">等人接</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="relay-taken" className="grid gap-2">
        <h3 id="relay-taken" className="font-heading font-black">
          我接到的
        </h3>
        {taken.length === 0 ? (
          <p className="text-sm text-muted-foreground">這季還沒接到別人的鼓舞旗或封印。</p>
        ) : (
          <ul className="grid">
            {taken.map(e => {
              const Icon = ICON[e.type] ?? FlagIcon;
              return (
                <li
                  key={e.effectId}
                  className="flex items-center gap-3 border-b-2 border-dashed border-caramel-soft py-2 text-sm last:border-0"
                >
                  <Icon className="size-4 shrink-0 text-currency" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {e.source.displayName ?? "冒險者"} 的{EFFECT_NAME[e.type]}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {e.takenAt ? dateTimeLabel(e.takenAt) : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-heading font-bold tabular-nums">
                    {fmt(e.value)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
