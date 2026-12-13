import { useId, useState, type FormEvent, type ReactNode } from "react";
import { ChevronRightIcon, LockIcon, SearchIcon, Trash2Icon } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InfoSheet from "@/components/InfoSheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { fieldCls } from "./shared";

// 後台每一區共用的一套「帳本」：區塊標題列 → 帳本列表 → 點一列從側邊（手機從底部）拉出編輯單。
// 沒有寫入權限時編輯單照樣打開、欄位全部鎖住，按鈕換成一句說明。

export function SectionBar({
  title,
  count,
  readOnly,
  children,
}: {
  title: string;
  count?: number;
  readOnly?: boolean;
  /** 右側：搜尋、新增 */
  children?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="font-heading text-xl font-black">
        {title}
        {count !== undefined && (
          <span className="ml-2 text-base font-bold text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </h2>
      {readOnly && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
          <LockIcon className="size-3" aria-hidden="true" />
          唯讀
        </span>
      )}
      <div className="ml-auto flex items-center gap-2 has-[input]:w-full sm:has-[input]:w-auto">
        {children}
      </div>
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <label className="relative block min-w-0 flex-1 sm:w-56 sm:flex-none">
      <span className="sr-only">{label}</span>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={label}
        className={cn(fieldCls, "pl-9")}
      />
    </label>
  );
}

/** 帳本外框；head 是桌機才出現的欄名列 */
export function Ledger({
  head,
  children,
  className,
}: {
  head?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[20px] border-2 border-caramel bg-card dark:border-custard/70",
        className
      )}
    >
      {head && (
        <div
          aria-hidden="true"
          className="hidden border-b-2 border-caramel-soft bg-muted/50 px-4 py-2 text-xs text-muted-foreground md:block"
        >
          {head}
        </div>
      )}
      <ul>{children}</ul>
    </div>
  );
}

export function LedgerRow({
  onClick,
  label,
  active,
  children,
}: {
  onClick: () => void;
  /** 讀螢幕器唸的動作，例如「編輯 某某」 */
  label: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="border-t border-dashed border-caramel-soft first:border-t-0">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset active:bg-muted",
          active && "bg-slot hover:bg-slot"
        )}
      >
        <div className="min-w-0 flex-1">{children}</div>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </li>
  );
}

export function LedgerEmpty({ children }: { children: ReactNode }) {
  return <li className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</li>;
}

export function LedgerSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="grid gap-2 rounded-[20px] border-2 border-caramel-soft p-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 rounded-xl" />
      ))}
    </div>
  );
}

export function Avatar({
  src,
  name,
  className,
}: {
  src?: string | null;
  name: string;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = src && broken !== src;
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted font-heading text-sm font-bold text-muted-foreground",
        className
      )}
    >
      {ok ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setBroken(src)}
          className="size-full object-cover"
        />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}

const TONES = {
  live: "bg-success/15 text-success",
  soon: "bg-slot text-foreground ring-1 ring-caramel-soft ring-inset",
  off: "bg-muted text-muted-foreground",
  warn: "bg-destructive/10 text-destructive",
} as const;

export function Tag({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-bold whitespace-nowrap",
        TONES[tone]
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  error?: string;
  hint?: ReactNode;
  /** 收到 id 後要接到輸入框上 */
  children: (id: string, describedBy: string | undefined) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children(id, noteId)}
      {(error || hint) && (
        <p
          id={noteId}
          className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}

/** 幾個選項擇一：星等、活動類型、比對方式 */
export function Segmented<K extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: K;
  onChange: (k: K) => void;
  options: { key: K; label: ReactNode }[];
}) {
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-bold" aria-hidden="true">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-label={label}
        className="flex w-full rounded-xl border-2 border-caramel-soft p-0.5"
      >
        {options.map(o => {
          const on = o.key === value;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.key)}
              className={cn(
                "min-h-10 flex-1 rounded-[10px] px-3 font-heading text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed",
                on
                  ? "bg-caramel text-custard dark:bg-custard dark:text-on-custard"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 編輯單。新增與編輯共用；readOnly 時整張表單 disabled、底部換成說明。
 * 刪除另外再確認一次（後果寫在 deleteNote）。
 */
export function EditorSheet({
  open,
  onClose,
  title,
  description,
  readOnly,
  writeLevel,
  saving,
  error,
  onSubmit,
  submitText = "儲存",
  onDelete,
  deleteName,
  deleteNote,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  readOnly: boolean;
  /** 唯讀時告訴管理員要幾級才能改 */
  writeLevel?: number;
  saving: boolean;
  error?: string | null;
  onSubmit: () => void;
  submitText?: string;
  onDelete?: () => Promise<void>;
  /** 確認框標題裡的名字 */
  deleteName?: string;
  deleteNote?: string;
  /** 儲存以外的動作（例如開放賽季），放在刪除旁邊 */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!readOnly && !saving) onSubmit();
  };

  const runDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete();
      setConfirm(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "刪除失敗，請稍後再試。");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <InfoSheet
      open={open}
      onOpenChange={o => !o && !saving && onClose()}
      title={title}
      description={description}
      className="pb-0"
    >
      <form onSubmit={submit} noValidate className="grid gap-4">
        <fieldset disabled={readOnly || saving} className="grid min-w-0 gap-4">
          {children}
        </fieldset>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-2 border-t-2 border-caramel-soft bg-popover px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {readOnly ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <LockIcon className="size-4" aria-hidden="true" />
              {writeLevel ? `需要權限 ${writeLevel} 才能修改` : "這筆資料不能修改"}
            </p>
          ) : (
            <>
              {onDelete && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirm(true);
                  }}
                  disabled={saving}
                >
                  <Trash2Icon aria-hidden="true" />
                  刪除
                </Button>
              )}
              {footer}
              <Button type="submit" className="ml-auto min-w-28" disabled={saving}>
                {saving ? "儲存中…" : submitText}
              </Button>
            </>
          )}
        </div>
      </form>
      {onDelete && (
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title={deleteName ? `刪除「${deleteName}」？` : "確定刪除？"}
          description={deleteNote ?? "刪除後無法復原。"}
          confirmText="刪除"
          destructive
          busy={deleting}
          error={deleteError}
          onConfirm={runDelete}
        />
      )}
    </InfoSheet>
  );
}
