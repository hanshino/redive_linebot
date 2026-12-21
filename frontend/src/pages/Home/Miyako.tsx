import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import ArtSlot from "@/components/ArtSlot";
import { art, type ArtName } from "@/art";
import { cn } from "@/lib/utils";

export type MiyakoMood = "busy" | "done" | "night";

// 忙碌時的走位：x 是她在走道上的位置（0 = 最左、100 = 最右）
// 探頭不走位：她先在原地淡出，頭從右緣探進來，下一拍再從右緣飄出來
const BEATS: { x: number; pose: ArtName }[] = [
  { x: 10, pose: "miyakoCarry" },
  { x: 72, pose: "miyakoWave" },
  { x: 38, pose: "miyakoStamp" },
  { x: 100, pose: "miyakoPeek" },
  { x: 58, pose: "miyakoCarry" },
  { x: 0, pose: "miyakoWave" },
];
const STILL: Record<Exclude<MiyakoMood, "busy">, { x: number; pose: ArtName }> = {
  done: { x: 50, pose: "miyakoCheer" },
  night: { x: 85, pose: "miyakoSleep" },
};
const BEAT_MS = 5200;
const at = (b: number) => BEATS[((b % BEATS.length) + BEATS.length) % BEATS.length];
// 往左飄就轉身（固定順序，查上一拍就知道方向）
const facesLeft = (b: number) => at(b).x < at(b - 1).x;

// 首頁的看板娘：在櫃台走道上飄來飄去、換姿勢。純裝飾，不擋任何操作。
// 減少動態時不移動、不上下飄、不探頭，只依狀態換姿勢。
export default function Miyako({ mood, className }: { mood: MiyakoMood; className?: string }) {
  const reduce = useReducedMotion();
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    if (mood !== "busy") return;
    const id = setInterval(() => {
      if (!document.hidden) setBeat(b => b + 1);
    }, BEAT_MS);
    return () => clearInterval(id);
  }, [mood]);

  // 姿勢圖先載好，第一次換姿勢才不會空一下
  useEffect(() => {
    for (const b of BEATS) if (art[b.pose].src) new Image().src = art[b.pose].src!;
  }, []);

  const busy = mood === "busy";
  const now = busy ? at(beat) : STILL[mood];
  const peeking = busy && !reduce && now.pose === "miyakoPeek";
  // 探頭時，走道上的她維持上一拍的姿勢淡出；減少動態時直接跳過探頭
  const pose: ArtName = now.pose === "miyakoPeek" ? at(beat - 1).pose : now.pose;
  const x = reduce ? 50 : now.x;
  const afterPeek = busy && !reduce && at(beat - 1).pose === "miyakoPeek";
  const left = busy && !reduce && facesLeft(peeking ? beat - 1 : beat);
  // ponytail: 佔位圖有文字，翻面會變鏡像字，等真圖到了才翻
  const flip = left && art[pose].src !== null;

  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none relative overflow-hidden", className)}
    >
      {/* 寬度扣掉角色本身，x 的百分比才會剛好落在走道內 */}
      <motion.div
        className="absolute inset-y-0 left-0 w-[calc(100%-var(--miyako-size))]"
        initial={false}
        animate={{ x: `${x}%`, opacity: peeking ? 0 : 1 }}
        transition={
          reduce
            ? { duration: 0 }
            : peeking
              ? // 先淡出，看不見了才瞬移到右緣，下一拍從右緣飄出來
                { opacity: { duration: 0.25 }, x: { delay: 0.3, duration: 0 } }
              : {
                  // 探頭剛縮回去：等頭完全離開畫面才現身，不然右緣會同時有兩個她
                  x: { duration: 1.6, ease: [0.45, 0, 0.25, 1], delay: afterPeek ? 0.35 : 0 },
                  opacity: { duration: 0.4, delay: afterPeek ? 0.35 : 0 },
                }
        }
      >
        <div className="absolute bottom-0 left-0 size-(--miyako-size)">
          <span className="absolute inset-x-[22%] bottom-0 h-2 rounded-[50%] bg-black motion-safe:animate-[ghost-shadow_2.8s_ease-in-out_infinite]" />
          <div className="absolute inset-x-0 top-0 bottom-3 motion-safe:animate-[ghost-bob_2.8s_ease-in-out_infinite]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={pose}
                className="size-full"
                style={{ scaleX: flip ? -1 : 1 }}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.18 }}
              >
                <ArtSlot name={pose} dark className="size-full rounded-2xl object-contain" />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* 探頭：貼著走道右緣，從畫面外滑進來、再縮回去 */}
      <AnimatePresence>
        {peeking && (
          <motion.div
            key="peek"
            className="absolute right-0 bottom-3 size-(--miyako-size)"
            initial={{ x: "55%" }}
            animate={{ x: 0 }}
            exit={{ x: "55%", transition: { duration: 0.3, ease: "easeIn" } }}
            transition={{ duration: 0.5, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            <ArtSlot name="miyakoPeek" dark className="size-full object-contain" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
