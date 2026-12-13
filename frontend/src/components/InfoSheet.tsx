import { useEffect, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import useDesktop from "@/hooks/useDesktop";
import { cn } from "@/lib/utils";

// 讀資料用的抽屜：手機從底部滑出（有拖拉把手），桌機從右側滑出、整頁高。
// 打開時不把焦點框畫在關閉鈕上（看起來像出錯），鍵盤 Tab 進來才會出現。
export default function InfoSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** 只給讀螢幕器；畫面上不重複標題 */
  description: string;
  children: ReactNode;
  className?: string;
}) {
  const desktop = useDesktop();
  useEffect(() => {
    if (open) track("sheet_open", { name: description });
  }, [open, description]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        showCloseButton={false}
        onOpenAutoFocus={e => e.preventDefault()}
        className={cn(
          "gap-0 overflow-y-auto outline-none",
          desktop
            ? "w-full sm:max-w-md"
            : "max-h-[85dvh] rounded-t-3xl pb-[env(safe-area-inset-bottom)]"
        )}
      >
        {!desktop && (
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-caramel-soft"
          />
        )}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-popover py-2 pr-2 pl-5">
          <SheetTitle className="font-heading text-xl font-black">{title}</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="關閉">
              <XIcon />
            </Button>
          </SheetClose>
        </div>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        <div className={cn("px-5 pt-1 pb-6", className)}>{children}</div>
      </SheetContent>
    </Sheet>
  );
}
