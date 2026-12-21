import { useEffect } from "react";
import ArtSlot from "@/components/ArtSlot";
import { Button } from "@/components/ui/button";
import { page, track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

// 載入失敗：說明＋重試。失敗永遠跟「沒有資料」長得不一樣，也不給玩家看技術細節。
export default function LoadError({
  message = "資料載入失敗，請檢查網路後再試一次。",
  onRetry,
  className,
}: {
  message?: string;
  onRetry?: () => void;
  className?: string;
}) {
  useEffect(() => track("load_error", { page: page(), message }), [message]);
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-destructive/40 bg-destructive/5 px-3 py-2 text-sm",
        className
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <ArtSlot
          name="miyakoOops"
          label={false}
          className="-my-1 h-20 w-auto shrink-0 bg-transparent"
        />
        {message}
      </span>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => (track("load_retry", { page: page() }), onRetry())}
        >
          重試
        </Button>
      )}
    </div>
  );
}
