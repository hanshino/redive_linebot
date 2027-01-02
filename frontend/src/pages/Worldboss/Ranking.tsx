import { useState } from "react";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type { RaidRankRow } from "@/types/api";
import { whole } from "./meta";

const SHOWN = 10;
const MEDALS = ["bg-medal-1", "bg-medal-2", "bg-medal-3"];

function Choice<K extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: K;
  options: readonly (readonly [K, string])[];
  onChange: (key: K) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-black/25 p-0.5">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={key === value}
          onClick={() => onChange(key)}
          className={cn(
            "min-h-11 rounded-full px-4 font-heading text-sm font-bold",
            key === value && "bg-cream text-on-miyako"
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// 排名：傷害與解題兩個榜，各有今日與本期。休息期間只看剛結束的那一期。
export default function Ranking({ live, version }: { live: boolean; version: number }) {
  const [board, setBoard] = useState<"damage" | "puzzle">("damage");
  const [picked, setPicked] = useState<"day" | "event">("day");
  const scope = live ? picked : "event";
  const { data, error, reload } = useApiData(
    () =>
      api
        .get<RaidRankRow[]>("/api/raid/ranking", { params: { scope, board } })
        .then(res => res.data),
    true,
    [scope, board, version]
  );
  const format = board === "damage" ? whole : (n: number) => n.toFixed(1);
  const top = data?.slice(0, SHOWN) ?? [];
  const mine = data?.find(row => row.me);
  const rows = mine && mine.rank > SHOWN ? [...top, mine] : top;

  return (
    <section aria-labelledby="raid-rank" className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="raid-rank" className="font-heading text-xl font-black">
          {live ? "排名" : "上一期排名"}
        </h2>
        <div className="flex flex-wrap gap-2">
          {live && (
            <Choice
              label="期間"
              value={picked}
              onChange={setPicked}
              options={[
                ["day", "今日"],
                ["event", "本期"],
              ]}
            />
          )}
          <Choice
            label="榜別"
            value={board}
            onChange={setBoard}
            options={[
              ["damage", "傷害"],
              ["puzzle", "解題"],
            ]}
          />
        </div>
      </div>
      {error && <LoadError onRetry={reload} className="bg-card text-card-foreground" />}
      {!data && !error && <Skeleton className="h-56 rounded-[20px] bg-stage-foreground/10" />}
      {data?.length === 0 && (
        <p className="py-6 text-center text-stage-foreground/75">還沒有人出刀</p>
      )}
      {rows.length > 0 && (
        <ol>
          {rows.map(row => (
            <li
              key={row.rank}
              aria-current={row.me || undefined}
              className={cn(
                "grid min-h-11 grid-cols-[30px_minmax(0,1fr)_auto] items-center border-t border-stage-foreground/15",
                row.me && "-mx-2.5 rounded-xl border-0 bg-custard/15 px-2.5"
              )}
            >
              <span
                className={cn(
                  "grid size-6 place-items-center font-heading text-[13px] font-black tabular-nums",
                  row.rank <= 3 && [
                    "rounded-full text-stage dark:text-background",
                    MEDALS[row.rank - 1],
                  ]
                )}
              >
                {row.rank}
              </span>
              <span className="truncate">{row.me ? "你" : (row.name ?? "冒險者")}</span>
              <span className="font-heading text-[17px] font-bold tabular-nums">
                {format(row.score)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
