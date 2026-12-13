import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import LiffProvider from "@/context/LiffProvider";
import App from "./App";
import "./index.css";
import "@/lib/theme";

// 載不到的圖片藏起來，露出底下的佔位底色，不要顯示瀏覽器的破圖 icon
// ponytail: one global listener instead of onError on every <img>
window.addEventListener(
  "error",
  e => {
    if (e.target instanceof HTMLImageElement) e.target.dataset.broken = "";
  },
  true
);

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
