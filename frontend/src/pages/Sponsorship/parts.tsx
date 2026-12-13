import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { CheckIcon, ChevronRightIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { dateTimeLabel } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { SponsorPlayer, Sponsorship } from "@/types/api";
import { BASE, fmtAmount, playerName } from "./format";

/** 帳本外框：紙底＋2px 焦糖框 */
export const frame = "rounded-[20px] border-2 border-caramel bg-card text-card-foreground";

/** 表單欄位共用外觀（比 shadcn Input 高，好按） */
export const field =
  "h-11 rounded-xl border-2 border-caramel-soft bg-background px-3 text-base outline-none focus-visible:border-caramel focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function Money({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn("font-heading font-black tabular-nums", className)}>
      <span className="mr-1 text-[0.6em] font-bold text-muted-foreground">NT$</span>
      {fmtAmount(value)}
    </span>
  );
}

export function PlayerAvatar({
  player,
  className,
}: {
  player: SponsorPlayer | null | undefined;
  className?: string;
}) {
  if (!player) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-full border-2 border-dashed border-caramel-soft font-heading text-sm font-bold text-muted-foreground",
          className
        )}
      >
        ?
      </span>
    );
  }
  return (
    <Avatar className={cn("size-10 shrink-0", className)}>
      {player.pictureUrl && <AvatarImage src={player.pictureUrl} alt="" />}
      <AvatarFallback className="bg-miyako font-heading font-bold text-on-miyako">
        {player.displayName?.[0] ?? "#"}
      </AvatarFallback>
    </Avatar>
  );
}

export function TypeTag({ type }: { type: Sponsorship["type"] }) {
  if (type !== "history") return null;
  return (
    <span className="rounded-full border border-caramel-soft px-2 text-xs leading-5 text-muted-foreground">
      補登
    </span>
  );
}

/** 一行小字附註：各段之間留空白，放不下的從後面截掉 */
export function Meta({ items }: { items: (string | null | undefined)[] }) {
  return (
    <span className="flex min-w-0 gap-2 text-xs text-muted-foreground">
      {items.filter(Boolean).map((t, i, all) => (
        <span key={i} className={i === all.length - 1 ? "truncate" : "shrink-0"}>
          {t}
        </span>
      ))}
    </span>
  );
}

/** 帳本的一行：玩家、日期與附註、金額。整行連到那筆紀錄。 */
export function LedgerRow({ s, showPlayer = true }: { s: Sponsorship; showPlayer?: boolean }) {
  return (
    <Link
      to={`${BASE}/${s.id}`}
      className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted"
    >
      {showPlayer && <PlayerAvatar player={s.player} />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          {showPlayer ? (
            <span
              className={cn(
                "truncate font-medium",
                !s.player && s.userId === null && "text-muted-foreground"
              )}
            >
              {s.player || s.userId === null ? playerName(s.player) : `玩家 #${s.userId}`}
            </span>
          ) : (
            <span className="font-medium tabular-nums">No.{s.id}</span>
          )}
          <TypeTag type={s.type} />
          {s.cardCount > 0 && (
            <span className="shrink-0 rounded-full bg-slot px-2 text-xs leading-5">
              序號 ×{s.cardCount}
            </span>
          )}
        </span>
        <Meta items={[dateTimeLabel(s.receivedAt), s.paymentMethod, s.externalRef]} />
      </span>
      <Money value={s.amount} className="shrink-0 text-lg" />
    </Link>
  );
}

/** 一位玩家的列：頭像＋名字，可以連到玩家頁 */
export function PlayerLine({
  player,
  to,
  trailing,
}: {
  player: SponsorPlayer;
  to?: string;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <PlayerAvatar player={player} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{playerName(player)}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">#{player.id}</span>
      </span>
      {trailing}
      {to && <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
    </>
  );
  if (!to) return <div className="flex min-h-12 items-center gap-3">{body}</div>;
  return (
    <Link
      to={to}
      className="-mx-2 flex min-h-12 items-center gap-3 rounded-xl px-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
    >
      {body}
    </Link>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error("這裡不能複製，請長按選取");
    }
  };
  return (
    <Button variant="ghost" size="icon" aria-label={done ? "已複製" : label} onClick={copy}>
      {done ? <CheckIcon className="text-success" /> : <CopyIcon />}
    </Button>
  );
}

/** 收據上的一列：左標籤、右值 */
export function SlipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-4 border-t border-dashed border-caramel-soft py-2 first:border-t-0">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-all">{children}</dd>
    </div>
  );
}

/** 收據：頂端打孔、2px 焦糖框。登記確認、完成、單筆頁都用這張。 */
export function Slip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative rounded-[6px_6px_16px_16px] border-2 border-caramel bg-card px-4 pt-5 pb-4 text-card-foreground",
        "before:absolute before:inset-x-0 before:-top-0.5 before:h-2 before:bg-[radial-gradient(circle_at_6px_0,var(--background)_4px,transparent_4.5px)] before:bg-size-[12px_8px] before:bg-repeat-x",
        className
      )}
    >
      {children}
    </div>
  );
}
