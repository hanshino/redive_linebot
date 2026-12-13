import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";

// 進站時 LIFF 初始化中的全頁等待：盤子上一顆會 Q 彈的布丁，焦糖沿著杯身慢慢流下來。
// 等超過 2 秒才輪播店裡的話；減少動態時布丁不動（動畫寫在 index.css 的 motion-safe 區）。

const LINES = ["焦糖熬煮中", "布丁還在冷藏", "擺盤中"];

export default function FullPageLoading() {
  const [line, setLine] = useState<number | null>(null);

  useEffect(() => {
    let i = 0;
    let tick: number | undefined;
    const start = window.setTimeout(() => {
      setLine(0);
      tick = window.setInterval(() => setLine((i = (i + 1) % LINES.length)), 1800);
    }, 2000);
    // 統計：載入畫面停超過 3 秒才記，看有多少人卡在進站
    const shownAt = performance.now();
    return () => {
      window.clearTimeout(start);
      window.clearInterval(tick);
      const ms = performance.now() - shownAt;
      if (ms > 3000) track("slow_boot", { seconds: Math.round(ms / 1000) });
    };
  }, []);

  return (
    <div role="status" className="grid min-h-dvh place-items-center bg-background">
      <div className="grid justify-items-center gap-3">
        <svg aria-hidden="true" viewBox="0 0 120 110" className="w-28 overflow-visible">
          <ellipse
            cx="60"
            cy="96"
            rx="48"
            ry="8"
            className="fill-slot stroke-caramel"
            strokeWidth="3"
          />
          <g className="pudding-jiggle">
            <path
              d="M30 94 L38 44 Q60 36 82 44 L90 94 Z"
              className="fill-custard stroke-caramel"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M38 44 Q60 36 82 44 L80 57 Q75 63 70 57 Q64 65 58 57 Q50 64 45 57 L40 57 Z"
              className="fill-caramel"
            />
            <path
              d="M43 64 L40 84"
              className="stroke-background opacity-60"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path d="M68 55 h4 v15 a2 2 0 0 1 -4 0 z" className="pudding-drip fill-caramel" />
          </g>
        </svg>
        <p className="h-5 text-sm font-bold text-muted-foreground">
          {line == null ? <span className="sr-only">載入中</span> : LINES[line]}
        </p>
      </div>
    </div>
  );
}
