import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import LiffProvider from "@/context/LiffProvider";
import App from "./App";
import "./index.css";
import "@/lib/theme";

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
