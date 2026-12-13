import { cn } from "@/lib/utils";
import type { TopicWord } from "@/types/api";

// 話題罐：最常出現的字放中間、字越大；下面一排是確切次數。
// 後端最多回 12 個字，用文字排就夠，不必畫 canvas。

// 0,1,2,3… → 中間往兩邊排：…3,1,0,2,4…
function centerOut<T>(items: T[]) {
  const out: T[] = [];
  items.forEach((it, i) => (i % 2 ? out.unshift(it) : out.push(it)));
  return out;
}

export default function WordJar({ words, label }: { words: TopicWord[]; label: string }) {
  const max = Math.max(1, ...words.map(w => w.count));
  return (
    <div className="grid gap-4">
      <ul
        aria-label={label}
        className="flex min-h-48 flex-wrap content-center items-baseline justify-center gap-x-4 gap-y-1 rounded-[1.25rem] border-2 border-caramel bg-card px-4 py-8"
      >
        {centerOut(words.map((w, i) => ({ w, i }))).map(({ w, i }) => {
          const ratio = Math.sqrt(w.count / max);
          return (
            <li
              key={w.keyword}
              className={cn(
                "font-heading leading-tight font-black break-all",
                i === 0 ? "text-cherry" : i < 4 ? "text-foreground" : "text-muted-foreground"
              )}
              style={{ fontSize: `${(0.9 + ratio * 1.7).toFixed(2)}rem` }}
            >
              {w.keyword}
              <span className="sr-only">，{w.count} 次</span>
            </li>
          );
        })}
      </ul>
      <ol aria-hidden="true" className="grid grid-cols-2 gap-x-6 text-sm sm:grid-cols-3">
        {words.map((w, i) => (
          <li
            key={w.keyword}
            className="flex items-baseline gap-2 border-b border-dashed border-caramel-soft py-1.5"
          >
            <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{w.keyword}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {w.count.toLocaleString()} 次{w.userCount ? `，${w.userCount} 人` : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
