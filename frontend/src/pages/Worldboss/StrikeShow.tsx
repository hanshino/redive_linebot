import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { motion, useReducedMotion } from "motion/react";
import ArtSlot from "@/components/ArtSlot";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RaidOutcome } from "@/types/api";
import { MOVE, whole, type Roster } from "./meta";
import { Head } from "./Picker";
import { ANSWERS, type Puzzle } from "./raidRules";

// 出場 → 王出招 → 擋下或減半 → 三隻輪流 → 等玩家蓋章
const BEATS = [650, 1000, 1750, 2170, 2590, 3300];
const END = BEATS.length;

// 出刀演出：數字都是伺服器算好的結果，這裡只負責演。點畫面直接跳到結果。
export default function StrikeShow({
  outcome,
  puzzle,
  roster,
  bossName,
  bossImage,
  onStamp,
}: {
  outcome: RaidOutcome;
  puzzle: Puzzle;
  roster: Roster;
  bossName: string;
  bossImage: string | null;
  onStamp: () => void;
}) {
  const reduce = useReducedMotion();
  const [beat, setBeat] = useState(0);
  const step = reduce ? END : beat;

  useEffect(() => {
    const timers = BEATS.map((ms, n) => setTimeout(() => setBeat(now => Math.max(now, n + 1)), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  const ended = step >= END;
  const { hits, blocked } = outcome;
  const guard = blocked
    ? hits.findIndex(
        (hit, n) => n <= puzzle.slot && roster.get(hit.unitId)?.trait === ANSWERS[puzzle.move]
      )
    : -1;
  const marked = guard >= 0 ? guard : puzzle.slot;
  const landed = hits.slice(0, Math.max(0, step - 2));
  const total = landed.reduce((sum, hit) => sum + hit.damage, 0);

  return (
    <Dialog.Root open onOpenChange={open => !open && (ended ? onStamp() : setBeat(END))}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={e => e.preventDefault()}
          onClick={() => setBeat(END)}
          className="fixed inset-0 z-50 cursor-pointer overflow-hidden bg-stage text-stage-foreground outline-none"
        >
          <Dialog.Title className="sr-only">出刀</Dialog.Title>
          <div className="relative mx-auto flex h-full max-w-xl flex-col">
            <motion.div
              initial={{ scale: 1.25, opacity: 0 }}
              animate={
                step === 1
                  ? { y: [0, 46, 0], scale: [1, 1.12, 1], opacity: 1 }
                  : step >= 3 && !ended
                    ? { x: [0, step % 2 ? -9 : 9, 0], scale: 1, opacity: 1 }
                    : { scale: 1, opacity: 1, x: 0, y: 0 }
              }
              transition={{ duration: step === 0 ? 0.7 : 0.35 }}
              className="h-[42dvh] shrink-0 [mask-image:linear-gradient(#000_74%,transparent)]"
            >
              {bossImage ? (
                <img src={bossImage} alt={bossName} className="size-full object-cover" />
              ) : (
                <ArtSlot name="worldboss" dark fluid label={false} className="size-full" />
              )}
            </motion.div>
            {(step === 1 || step === 2) && (
              <motion.p
                initial={{ opacity: 0, scale: 2, rotate: -6 }}
                animate={{ opacity: 1, scale: 1, rotate: -6 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-x-0 top-[24dvh] text-center font-heading text-[58px] leading-none font-black [-webkit-text-stroke:9px_var(--stage)] [paint-order:stroke_fill]"
              >
                {MOVE[puzzle.move]}！
              </motion.p>
            )}
            <ol className="grid grid-cols-3 gap-2 px-3.5 text-center">
              {hits.map((hit, n) => {
                const shown = step >= 2 && n === marked;
                return (
                  <motion.li
                    key={hit.unitId}
                    initial={{ y: 60, opacity: 0 }}
                    animate={{ y: !ended && step === n + 3 ? -16 : 0, opacity: 1 }}
                    transition={{ duration: step === 0 ? 0.45 : 0.18, delay: step ? 0 : n * 0.08 }}
                  >
                    <Head
                      unitId={hit.unitId}
                      className={cn(
                        "mx-auto size-22 rounded-[22px] border-3 border-stage-foreground transition-transform",
                        shown && blocked && "scale-110 border-miyako ring-7 ring-miyako/30",
                        shown && !blocked && "dark -rotate-7 border-cherry opacity-60"
                      )}
                    />
                    <span
                      className={cn(
                        "mt-3 block min-h-5 text-sm font-bold",
                        blocked ? "text-miyako" : "dark text-cherry"
                      )}
                    >
                      {shown && (blocked ? "擋下了！" : "傷害減半")}
                    </span>
                    <span className="block min-h-8 font-heading text-[22px] font-black text-custard tabular-nums">
                      {n < landed.length && whole(hit.damage)}
                    </span>
                  </motion.li>
                );
              })}
            </ol>
            <p
              aria-live="polite"
              className="mt-3 min-h-16 text-center font-heading text-[clamp(2.75rem,8dvh,3.5rem)] leading-tight font-black text-custard tabular-nums"
            >
              {ended
                ? whole(outcome.damage)
                : total > 0 && <span aria-hidden="true">{whole(total)}</span>}
            </p>
            {ended && outcome.defeated && (
              <p className="text-center font-heading text-lg font-black">
                {bossName}被你打倒了！第 {outcome.boss.kills} 次討伐
              </p>
            )}
            {ended && (
              <motion.div
                initial={{ y: 60, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="relative mx-4 mt-auto mb-[max(1.125rem,env(safe-area-inset-bottom))]"
              >
                <ArtSlot
                  name="miyakoStamp"
                  label={false}
                  className="pointer-events-none absolute right-1 bottom-9 z-10 w-24 [@media(min-height:790px)]:w-34"
                />
                <Button
                  size="lg"
                  autoFocus
                  className="w-full"
                  onClick={e => {
                    e.stopPropagation();
                    onStamp();
                  }}
                >
                  蓋章
                </Button>
              </motion.div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
