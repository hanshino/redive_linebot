import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { motion } from "motion/react";
import { Check, Sparkles } from "lucide-react";
import ArtSlot from "@/components/ArtSlot";
import { weekdayOf, WEEKDAYS } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { TodayPayload } from "@/types/api";
import { formatLeft, type TicketItem } from "./ticketItems";

interface Props {
  date: string;
  items: TicketItem[];
  xp: TodayPayload["xp"];
  earned: TodayPayload["earned"];
  tomorrow: string[];
  /** 核心資料（簽到）沒抓到時不能蓋完售 */
  canComplete: boolean;
  onProtect: () => void;
  onStamps: () => void;
  /** 小票底部撕得下來的集點聯 */
  stub?: ReactNode;
}

function useNow(enabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [enabled]);
  return now;
}

function Row({
  item,
  next,
  now,
  onProtect,
  onStamps,
}: { item: TicketItem; next: boolean; now: number } & Pick<Props, "onProtect" | "onStamps">) {
  const left = item.deadline ? Date.parse(item.deadline) - now : null;
  const body = (
    <>
      {item.tone === "new" ? (
        <Sparkles aria-hidden="true" className="size-5.5 shrink-0 text-miyako" />
      ) : (
        <span
          aria-hidden="true"
          className="size-5.5 shrink-0 rounded-[6px] border-2 border-caramel"
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{item.label}</span>
        {item.sub && (
          <span className="block text-xs leading-snug text-muted-foreground">{item.sub}</span>
        )}
      </span>
      {item.action?.kind === "protect" ? (
        <span className="shrink-0 rounded-full border-[1.5px] border-caramel px-2.5 py-1 font-heading text-xs font-bold">
          {item.value}
        </span>
      ) : left != null ? (
        <span
          className={cn(
            "shrink-0 font-heading font-bold text-cherry tabular-nums",
            left < 600000 && "motion-safe:animate-pulse"
          )}
          aria-label={`剩 ${formatLeft(left)}`}
        >
          {formatLeft(left)}
        </span>
      ) : (
        item.value && (
          <span
            className={cn("shrink-0 font-heading font-bold tabular-nums", next && "text-cherry")}
          >
            {item.value}
          </span>
        )
      )}
    </>
  );
  const cls = cn(
    "flex min-h-11 w-full items-center gap-3 py-2.5 text-left",
    next && "-mx-2 w-[calc(100%+1rem)] rounded-xl bg-slot px-2",
    item.action &&
      "transition-[color,background-color,transform] hover:text-cherry active:scale-[0.99] active:bg-slot/70"
  );
  if (item.action?.kind === "link")
    return (
      <Link to={item.action.to} className={cls}>
        {body}
      </Link>
    );
  if (item.action)
    return (
      <button
        type="button"
        onClick={item.action.kind === "protect" ? onProtect : onStamps}
        className={cls}
      >
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

// 本日點單：一行一件事，做完收成一行，全部做完蓋「完售」。
export default function Ticket({
  date,
  items,
  xp,
  earned,
  tomorrow,
  canComplete,
  onProtect,
  onStamps,
  stub,
}: Props) {
  const open = items.filter(i => i.tone !== "done");
  const done = items.filter(i => i.tone === "done");
  const todoCount = items.filter(i => i.tone === "todo" && !i.optional).length;
  const now = useNow(items.some(i => i.deadline));
  const [, m, d] = date.split("-").map(Number);

  return (
    <motion.article
      aria-label="本日點單"
      initial={{ clipPath: "inset(0 0 100% 0)" }}
      animate={{ clipPath: "inset(0 0 0% 0)" }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="relative rounded-b-sm bg-card px-4 pt-4 text-card-foreground shadow-[0_10px_24px_rgb(0_0_0/0.28)] before:absolute before:inset-x-0 before:-top-2.5 before:h-2.5 before:bg-[radial-gradient(circle_at_7px_0,transparent_6px,var(--card)_6.5px)] before:bg-size-[14px_10px] before:bg-repeat-x"
    >
      <header className="flex items-baseline justify-between">
        <h2 className="text-sm text-muted-foreground">本日點單</h2>
        <span className="font-heading text-2xl font-black">
          {m}/{d} {WEEKDAYS[weekdayOf(date)]}
        </span>
      </header>
      <hr className="my-2.5 border-t-2 border-dashed border-caramel-soft" />

      {todoCount === 0 && canComplete ? (
        <div className="relative pt-1 text-center">
          <motion.span
            aria-hidden="true"
            initial={{ scale: 2, opacity: 0, rotate: -14 }}
            animate={{ scale: 1, opacity: 1, rotate: -14 }}
            transition={{ delay: 0.8, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="absolute -top-1 right-0 z-10 grid size-24 place-items-center rounded-full border-4 border-cherry bg-card/70 font-heading text-2xl leading-none font-black text-cherry"
          >
            <span>完售</span>
          </motion.span>
          <ArtSlot name="shopkeeperCheer" className="mx-auto mb-3 w-full rounded-2xl" />
          <p className="font-heading text-xl font-black">今天的點單都完成了</p>
        </div>
      ) : null}

      {open.length > 0 && (
        <ul>
          {open.map((it, idx) => (
            <li key={it.key}>
              <Row
                item={it}
                next={idx === 0 && it.tone === "todo" && !it.optional}
                now={now}
                onProtect={onProtect}
                onStamps={onStamps}
              />
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <details className="group py-2 text-sm text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="flex">
              {done.slice(0, 5).map(i => (
                <span
                  key={i.key}
                  className="-mr-1 grid size-4.5 place-items-center rounded-[5px] border-2 border-card bg-caramel text-[10px] text-custard"
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ))}
            </span>
            <span className="ml-1">
              已完成 {done.length} 件{todoCount === 0 && "：" + done.map(i => i.label).join("、")}
            </span>
            <span aria-hidden="true" className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <ul className="mt-1 grid gap-1 pl-7">
            {done.map(i => (
              <li key={i.key} className="flex justify-between">
                <span className="line-through decoration-caramel-soft">{i.label}</span>
                {i.value && <span className="font-heading">{i.value}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <hr className="my-2.5 border-t-2 border-dashed border-caramel-soft" />
      {xp && (
        <p className="flex justify-between text-sm">
          <span className="text-muted-foreground">今日經驗</span>
          <span className="font-heading font-bold tabular-nums">
            {xp.rawExp.toLocaleString()} XP（第{["", "一", "二", "三"][xp.tier] ?? xp.tier}階）
          </span>
        </p>
      )}
      <p className="flex justify-between font-heading text-lg font-black">
        <span>本日已賺</span>
        <span className="tabular-nums">◆ {earned.total.toLocaleString()}</span>
      </p>
      {earned.bySource.length > 0 && (
        <ul className="flex flex-wrap justify-end gap-x-3 text-xs text-muted-foreground">
          {earned.bySource.map(s => (
            <li key={s.source}>
              {s.label} {s.amount.toLocaleString()}
            </li>
          ))}
        </ul>
      )}
      {todoCount === 0 && canComplete && tomorrow.length > 0 && (
        <section className="mt-3 rounded-xl bg-slot px-3 py-2 text-sm">
          <h3 className="font-heading font-bold">明天</h3>
          <ul className="mt-0.5 grid gap-0.5">
            {tomorrow.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
      {stub ?? <div className="h-4" />}
    </motion.article>
  );
}
