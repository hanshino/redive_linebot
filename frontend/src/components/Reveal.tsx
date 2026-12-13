import type { ReactNode } from "react";
import { motion, type Variants } from "motion/react";

// 進頁時的唯一一段編排動畫：區塊依序淡入上浮一次。減少動態時由 MotionConfig 關掉位移。
const parent: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } };
const child: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
};

interface Props {
  className?: string;
  children: ReactNode;
}

export function Reveal({ className, children }: Props) {
  return (
    <motion.div className={className} variants={parent} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

export function RevealItem({ className, children }: Props) {
  return (
    <motion.div className={className} variants={child}>
      {children}
    </motion.div>
  );
}
