import type { ReactNode } from "react";
import { motion } from "motion/react";
import ArtSlot from "@/components/ArtSlot";

// 店面主視覺：手機 2:1、桌機 3:1。素材進來時輕輕推近一次。
export default function Hero({ children }: { children?: ReactNode }) {
  return (
    <div className="relative">
      <motion.div
        initial={{ scale: 1.04, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        className="overflow-hidden rounded-[20px] border-2 border-caramel"
      >
        <ArtSlot name="heroShop" fluid className="aspect-[2/1] w-full border-0 md:aspect-[3/1]" />
      </motion.div>
      {children}
    </div>
  );
}
