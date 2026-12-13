import { useEffect, type ReactNode } from "react";
import { page, track } from "@/lib/analytics";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** 一句話說明後果；細節放 children */
  description?: string;
  children?: ReactNode;
  confirmText: string;
  onConfirm: () => void;
  busy?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  /** 表單內的錯誤訊息 */
  error?: string | null;
}

// 花女神石、不可逆動作的確認框。送出中不能關、不能重送。
export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmText,
  onConfirm,
  busy = false,
  disabled = false,
  destructive = false,
  error,
}: Props) {
  // 統計：打開了幾次、幾次是使用者自己取消（成功後由上層關掉的不算取消）。
  // 只記頁面，不記標題：標題裡可能有其他玩家的名字。
  useEffect(() => {
    if (open) track("confirm_open", { page: page() });
  }, [open]);
  return (
    <AlertDialog
      open={open}
      onOpenChange={o => {
        if (busy) return;
        if (!o) track("confirm_cancel", { page: page(), hadError: Boolean(error) });
        onOpenChange(o);
      }}
    >
      <AlertDialogContent
        className="rounded-[20px] border-2 border-caramel outline-none"
        tabIndex={-1}
        // 預設會把焦點放在「取消」並畫出焦點框，看起來像出錯；改成放在整個對話框上
        onOpenAutoFocus={e => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-xl">{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          {/* 不用 AlertDialogAction：它按下就關，失敗時錯誤訊息會跟著消失 */}
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={busy || disabled}
            onClick={onConfirm}
          >
            {busy ? "處理中…" : confirmText}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
