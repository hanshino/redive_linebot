import { useState } from "react";
import { CheckIcon, SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { RecentTrade } from "@/types/api";
import { ago, stoneText, type BoardRow } from "./shared";

export type BoardFilter = "all" | "sell" | "buy";

const SEARCH_FROM = 12;

function Price({
  side,
  hot = false,
  label,
}: {
  side: BoardRow["ask"];
  /** 現在就能成交：你手上有這隻、又有人在收購 */
  hot?: boolean;
  label: string;
}) {
  if (!side)
    return (
      <span className="text-right text-muted-foreground">
        <span
          aria-hidden="true"
          className="inline-block h-0.5 w-3 rounded-full bg-caramel-soft align-middle"
        />
        <span className="sr-only">沒有{label}</span>
      </span>
    );
  return (
    <span className="text-right">
      <span className="sr-only">{label}</span>
      <span className={cn("block font-heading font-black tabular-nums", hot && "text-cherry")}>
        {stoneText(side.price)}
      </span>
      <span className="block text-xs text-muted-foreground tabular-nums">{side.count} 張</span>
    </span>
  );
}

// 價目板：一隻角色一列，左邊是最便宜的賣單，右邊是出價最高的收購單。
export function Board({
  rows,
  filter,
  owned,
  onOpen,
}: {
  rows: BoardRow[];
  filter: BoardFilter;
  owned: Set<number> | null;
  onOpen: (itemId: number) => void;
}) {
  const [q, setQ] = useState("");
  const shown = rows
    .filter(r => (filter === "sell" ? r.ask : filter === "buy" ? r.bid : true))
    .filter(r => !q.trim() || r.name.includes(q.trim()))
    .sort((a, b) =>
      filter === "sell"
        ? a.ask!.price - b.ask!.price
        : filter === "buy"
          ? b.bid!.price - a.bid!.price
          : (b.ask?.count ?? 0) + (b.bid?.count ?? 0) - (a.ask?.count ?? 0) - (a.bid?.count ?? 0)
    );

  return (
    <div className="grid gap-3">
      {rows.length >= SEARCH_FROM && (
        <label className="relative block">
          <span className="sr-only">找角色</span>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="找角色"
            className="h-11 rounded-full border-2 border-caramel-soft bg-card pl-9"
          />
        </label>
      )}
      <div className="overflow-hidden rounded-[20px] border-2 border-caramel bg-card">
        <div
          aria-hidden="true"
          className="grid grid-cols-[2.75rem_minmax(0,1fr)_5rem_5rem] gap-2 border-b-2 border-caramel bg-slot px-3 py-2 text-xs font-bold text-muted-foreground"
        >
          <span className="col-span-2">角色</span>
          <span className="text-right">最低售價</span>
          <span className="text-right">最高收購</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {q.trim() ? `沒有叫「${q.trim()}」的掛單` : "這邊現在沒有單"}
          </p>
        ) : (
          <ul>
            {shown.map((r, i) => {
              const mine = owned?.has(r.itemId) ?? false;
              return (
                <li
                  key={r.itemId}
                  className="border-t border-dashed border-caramel-soft first:border-0"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(r.itemId)}
                    className="grid min-h-16 w-full grid-cols-[2.75rem_minmax(0,1fr)_5rem_5rem] items-center gap-2 px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <span className="relative">
                      <img
                        src={r.headImage}
                        alt=""
                        loading={i < 10 ? "eager" : "lazy"}
                        className="size-11 rounded-xl border-2 border-caramel object-cover"
                      />
                      {mine && (
                        <CheckIcon
                          aria-hidden="true"
                          className="absolute -right-1 -bottom-1 size-4 rounded-full bg-cherry p-0.5 text-primary-foreground"
                        />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{r.name}</span>
                      <span className="block text-xs text-cherry">
                        <span aria-hidden="true">{"★".repeat(r.star)}</span>
                        <span className="sr-only">{r.star} 星</span>
                        {mine && <span className="sr-only">，你有這隻</span>}
                      </span>
                    </span>
                    <Price side={r.ask} label="賣單" />
                    <Price side={r.bid} label="收購單" hot={mine && !!r.bid} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// 剛成交：定價參考，不寫誰跟誰。
export function RecentList({
  items,
  onOpen,
}: {
  items: RecentTrade[];
  onOpen: (itemId: number) => void;
}) {
  return (
    <ol className="rounded-[20px] border-2 border-caramel bg-card px-1">
      {items.map(t => (
        <li key={t.id} className="border-t border-dashed border-caramel-soft first:border-0">
          <button
            type="button"
            onClick={() => onOpen(t.itemId)}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t.headImage && (
              <img
                src={t.headImage}
                alt=""
                loading="lazy"
                className="size-8 shrink-0 rounded-lg border-2 border-caramel object-cover"
              />
            )}
            <span className="min-w-0 flex-1 truncate font-bold">{t.name}</span>
            <span className="font-heading font-black tabular-nums">{stoneText(t.price)}</span>
            <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">
              {ago(t.soldAt)}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
