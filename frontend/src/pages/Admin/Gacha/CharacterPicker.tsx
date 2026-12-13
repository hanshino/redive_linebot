import { useMemo, useState } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "../ui";
import { fieldCls } from "../shared";
import type { PoolCharacter } from "../types";
import { STAR, starOf } from "./meta";

// 從卡池挑角色：上面搜尋、下面可捲動的清單。單選（商店上架）或多選（活動主打）。
export default function CharacterPicker({
  label,
  characters,
  selected,
  onToggle,
  multiple = false,
  error,
}: {
  label: string;
  characters: PoolCharacter[];
  selected: number[];
  onToggle: (id: number) => void;
  /** 多選（活動主打）都是 SSR：兩欄、不顯示星等 */
  multiple?: boolean;
  error?: string;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? characters.filter(c => c.name.toLowerCase().includes(k)) : characters;
  }, [characters, q]);

  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold">{label}</span>
        {multiple && (
          <span className="text-xs text-muted-foreground tabular-nums">已選 {selected.length}</span>
        )}
      </div>
      <input
        type="search"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="搜尋角色"
        aria-label={`${label}：搜尋角色`}
        className={fieldCls}
      />
      <div
        role={multiple ? "group" : "radiogroup"}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        className={cn(
          "grid max-h-64 gap-1 overflow-y-auto rounded-xl border-2 p-1",
          multiple ? "grid-cols-2" : "grid-cols-1",
          error ? "border-destructive" : "border-caramel-soft"
        )}
      >
        {shown.length === 0 && (
          <p className="col-span-full px-2 py-6 text-center text-sm text-muted-foreground">
            沒有符合的角色
          </p>
        )}
        {shown.map(c => {
          const on = selected.includes(c.id);
          const star = STAR[starOf(c)];
          return (
            <button
              key={c.id}
              type="button"
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              onClick={() => onToggle(c.id)}
              className={cn(
                "flex min-h-12 items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed",
                on ? "bg-slot font-bold" : "hover:bg-muted/70"
              )}
            >
              <Avatar src={c.imageUrl} name={c.name} className="size-8 rounded-lg" />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {!multiple && (
                <span className={cn("text-xs font-bold", star?.cls)}>{star?.short}</span>
              )}
              <CheckIcon
                aria-hidden="true"
                className={cn("size-4 shrink-0", on ? "text-cherry" : "invisible")}
              />
            </button>
          );
        })}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
