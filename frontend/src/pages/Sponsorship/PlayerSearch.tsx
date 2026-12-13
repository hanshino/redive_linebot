import { useEffect, useId, useState } from "react";
import { SearchIcon } from "lucide-react";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import type { SponsorPlayerHit } from "@/types/api";
import { field, Meta, PlayerAvatar } from "./parts";
import { get, playerName } from "./format";

// 找玩家：名字模糊比對或貼 LINE userId 精確比對。停手 300ms 才查。
export default function PlayerSearch({
  onPick,
  label = "找玩家",
  invalid = false,
  autoFocus = false,
}: {
  onPick: (p: SponsorPlayerHit) => void;
  label?: string;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const hits = useApiData(
    () => get<{ items: SponsorPlayerHit[] }>("/players", { q }).then(r => r.items),
    q.length > 0,
    [q]
  );

  // 清空輸入框就收起結果，不等 debounce
  const open = text.trim().length > 0;

  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id={id}
          type="search"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="名字或 LINE userId"
          autoComplete="off"
          autoFocus={autoFocus}
          aria-invalid={invalid || undefined}
          className={cn(field, "w-full pl-9")}
        />
      </div>
      {open && hits.loading && <Skeleton className="h-12 rounded-xl" />}
      {open && hits.error && <LoadError message="搜尋失敗。" onRetry={hits.reload} />}
      {open && hits.data && hits.data.length === 0 && (
        <p className="px-1 text-sm text-muted-foreground">找不到「{q}」</p>
      )}
      {open && hits.data && hits.data.length > 0 && (
        <ul aria-label="搜尋結果" className="grid gap-0.5">
          {hits.data.map(p => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  setText("");
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
              >
                <PlayerAvatar player={p} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{playerName(p)}</span>
                  <Meta items={[`#${p.id}`, p.userId]} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
