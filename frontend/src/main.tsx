import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import LiffProvider from "@/context/LiffProvider";
import App from "./App";
import "./index.css";
import "@/lib/theme";
import { page, track } from "@/lib/analytics";

// 載不到的圖片藏起來，露出底下的佔位底色，不要顯示瀏覽器的破圖 icon
// ponytail: one global listener instead of onError on every <img>
window.addEventListener(
  "error",
  e => {
    if (e.target instanceof HTMLImageElement) {
      e.target.dataset.broken = "";
      track("img_broken", { page: page() });
    } else if (e instanceof ErrorEvent) {
      track("client_error", { page: page(), msg: String(e.message).slice(0, 120) });
    }
  },
  true
);
// API 失敗已經由 api.ts 記過，這裡只記其他沒接住的錯
window.addEventListener("unhandledrejection", e => {
  if (e.reason?.isAxiosError) return;
  track("client_error", { page: page(), msg: String(e.reason?.message ?? e.reason).slice(0, 120) });
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LiffProvider>
        <TooltipProvider>
          <App />
        </TooltipProvider>
      </LiffProvider>
    </MotionConfig>
  </StrictMode>
);
