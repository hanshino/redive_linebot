import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// 數字小牌：上面標籤、下面大數字。
export default function StatTile({
  label,
  value,
  unit,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border-2 border-caramel bg-card px-3 py-2.5", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-heading text-xl font-black">
        {value}
        {unit && <span className="ml-0.5 text-sm font-bold text-muted-foreground">{unit}</span>}
      </p>
    </div>
  );
}
