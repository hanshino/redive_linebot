import { useEffect, useState, type CSSProperties } from "react";
import { motion } from "motion/react";
import { FlagIcon, ScrollTextIcon } from "lucide-react";
import { toast } from "sonner";
import ArtSlot from "@/components/ArtSlot";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { tilt } from "@/lib/stamps";
import { cn } from "@/lib/utils";
import type {
  WorldBossAttackResult,
  WorldBossMe,
  WorldBossRound,
  WorldBossStatus,
} from "@/types/api";
import { ATTACK_ERRORS, EFFECT_NAME, fmt, hpPercent, isCleared } from "./meta";

type Me = NonNullable<WorldBossMe["current"]>;
type Status = NonNullable<WorldBossStatus>;

// 討伐板：五隻王一排（擊破的蓋章），選一隻當目標，下面出手。
export default function Board({
  status,
  me,
  groupId,
  onAttacked,
  onStale,
}: {
  status: Status;
  me: Me | null;
  groupId: string | null;
  onAttacked: (r: WorldBossAttackResult) => void;
  onStale: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [coolUntil, setCoolUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [last, setLast] = useState<{ n: number; r: WorldBossAttackResult } | null>(null);

  const rounds = status.rounds;
  const target =
    rounds.find(r => String(r.id) === picked && !isCleared(r)) ??
    rounds.find(r => !isCleared(r)) ??
    rounds[0];

  // 冷卻倒數：只在冷卻中每 250ms 更新一次
  useEffect(() => {
    if (!coolUntil) return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= coolUntil) {
        setCoolUntil(0);
        clearInterval(id);
      }
    }, 250);
    return () => clearInterval(id);
  }, [coolUntil]);

  const coolLeft = coolUntil ? Math.max(0, Math.ceil((coolUntil - now) / 1000)) : 0;

  async function attack(attackType: "standard" | "skill") {
    if (!target || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post<WorldBossAttackResult>("/api/world-boss/attack", {
        roundId: String(target.id),
        attackType,
        ...(groupId ? { groupId } : {}),
      });
      setLast(prev => ({ n: (prev?.n ?? 0) + 1, r: data }));
      onAttacked(data);
    } catch (err) {
      const { code } = apiError(err);
      toast.error((code && ATTACK_ERRORS[code]) || "出手失敗，請再試一次");
      if (code === "ROUND_CLEARED" || code === "ROUND_STALE" || code === "NO_ACTIVE_ROUND") {
        onStale();
      }
    } finally {
      setBusy(false);
      const t = Date.now();
      setNow(t);
      setCoolUntil(t + (me?.cooldownSeconds ?? 5) * 1000);
    }
  }

  const freshPos =
    last?.r.attack.cleared && !last.r.attack.cycleAdvanced ? last.r.attack.boss.position : null;

  return (
    <section aria-label="討伐板" className="grid gap-3">
      <ol className="grid grid-cols-5 gap-2" aria-label={`第 ${status.cycleNo} 輪的五隻王`}>
        {rounds.map(r => (
          <Token
            key={String(r.id)}
            round={r}
            selected={r === target}
            fresh={r.position === freshPos}
            onPick={() => setPicked(String(r.id))}
          />
        ))}
      </ol>

      {target && (
        <Target
          round={target}
          hit={last && String(last.r.attack.roundId) === String(target.id) ? last : null}
        />
      )}

      {status.ended ? (
        <p className="rounded-2xl border-2 border-dashed border-custard/60 px-4 py-3 text-center text-sm">
          賽季已經結束，正在結算名次。
        </p>
      ) : (
        me &&
        target && (
          <Attack
            me={me}
            disabled={busy || coolLeft > 0 || isCleared(target)}
            coolLeft={coolLeft}
            onAttack={attack}
          />
        )
      )}

      {last && <Receipt key={last.n} r={last.r} />}
    </section>
  );
}

function Token({
  round,
  selected,
  fresh,
  onPick,
}: {
  round: WorldBossRound;
  selected: boolean;
  fresh: boolean;
  onPick: () => void;
}) {
  const cleared = isCleared(round);
  const pct = hpPercent(round);
  const rot = tilt(round.position * 3);
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        disabled={cleared}
        aria-pressed={selected}
        aria-label={`${round.position} 號 ${round.name}，${cleared ? "已擊破" : `剩 ${pct}%`}`}
        className={cn(
          "grid min-h-[4.5rem] w-full content-start justify-items-center gap-1 rounded-2xl border-2 px-1 pt-2 pb-2.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
          selected
            ? "border-custard bg-custard text-on-custard"
            : "border-stage-foreground/25 hover:border-custard active:bg-stage-foreground/10",
          cleared && "border-stage-foreground/15 text-stage-foreground/55"
        )}
      >
        <span className="font-heading text-xl leading-none font-black tabular-nums">
          {round.position}
        </span>
        {cleared ? (
          <span
            aria-hidden="true"
            style={{ "--stamp-rot": `${rot}deg`, transform: `rotate(${rot}deg)` } as CSSProperties}
            className={cn(
              "grid h-8 place-items-center rounded-full border-2 border-cherry px-1.5 font-heading text-xs font-black text-cherry",
              fresh && "motion-safe:animate-stamp motion-reduce:animate-stamp-fade"
            )}
          >
            擊破
          </span>
        ) : (
          <>
            <span className="w-full truncate px-0.5 text-center text-xs">{round.name}</span>
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-4/5 overflow-hidden rounded-full",
                selected ? "bg-on-custard/20" : "bg-stage-foreground/15"
              )}
            >
              <span
                className={cn("block h-full rounded-full", selected ? "bg-cherry" : "bg-custard")}
                style={{ width: `${pct}%` }}
              />
            </span>
          </>
        )}
      </button>
    </li>
  );
}

function Target({
  round,
  hit,
}: {
  round: WorldBossRound;
  hit: { n: number; r: WorldBossAttackResult } | null;
}) {
  const pct = hpPercent(round);
  const { banner, seal } = round.pending_effects ?? { banner: 0, seal: 0 };
  return (
    <div className="relative overflow-hidden rounded-[20px] bg-background text-foreground">
      <div className="relative">
        {round.image ? (
          <img
            src={round.image}
            alt=""
            className="aspect-[16/10] w-full object-cover md:aspect-[16/9]"
          />
        ) : (
          <ArtSlot name="worldboss" label={false} fluid className="h-36 w-full" />
        )}
        {hit && (
          <motion.span
            key={hit.n}
            aria-hidden="true"
            initial={{ opacity: 1, y: 0, scale: 1.2 }}
            animate={{ opacity: 0, y: -48, scale: 1 }}
            transition={{ duration: 1.1, ease: "easeOut" }}
            className="pointer-events-none absolute inset-x-0 top-1/3 text-center font-heading text-4xl font-black text-cherry [text-shadow:0_2px_0_var(--background)]"
          >
            -{fmt(hit.r.attack.effectiveDamage)}
          </motion.span>
        )}
      </div>
      <div className="grid gap-2 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="min-w-0 truncate font-heading text-xl font-black">
            <span className="mr-1.5 text-muted-foreground tabular-nums">{round.position}</span>
            {round.name}
          </h2>
          <span className="shrink-0 font-heading text-lg font-black tabular-nums">{pct}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="剩餘血量"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-4 overflow-hidden rounded-full border-2 border-caramel bg-muted dark:border-custard"
        >
          <div
            className="h-full bg-cherry transition-transform duration-500 motion-reduce:transition-none"
            style={{ transform: `translateX(-${100 - pct}%)` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground tabular-nums">
            {fmt(round.current_hp)} / {fmt(round.max_hp)}
          </span>
          {(banner > 0 || seal > 0) && (
            <span className="flex gap-2">
              {banner > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slot px-2 py-0.5 text-xs font-bold text-foreground">
                  <FlagIcon className="size-3.5" aria-hidden="true" />
                  {EFFECT_NAME.banner} {banner}
                </span>
              )}
              {seal > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slot px-2 py-0.5 text-xs font-bold text-foreground">
                  <ScrollTextIcon className="size-3.5" aria-hidden="true" />
                  {EFFECT_NAME.seal} {seal}
                </span>
              )}
            </span>
          )}
        </div>
        {round.description && <p className="text-sm text-muted-foreground">{round.description}</p>}
      </div>
    </div>
  );
}

function Attack({
  me,
  disabled,
  coolLeft,
  onAttack,
}: {
  me: Me;
  disabled: boolean;
  coolLeft: number;
  onAttack: (t: "standard" | "skill") => void;
}) {
  const { daily, costs } = me;
  const left = daily.remaining;
  const hits = Math.floor(left / costs.standardCost);
  const pct = daily.limit ? Math.round((left / daily.limit) * 100) : 0;
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-heading font-bold">體力</span>
          <span className="tabular-nums">
            <b className="font-heading text-base text-custard">{left}</b>
            <span className="text-stage-foreground/70"> / {daily.limit}</span>
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="今天剩下的體力"
          aria-valuemin={0}
          aria-valuemax={daily.limit}
          aria-valuenow={left}
          className="h-2 overflow-hidden rounded-full bg-stage-foreground/15"
        >
          <div className="h-full rounded-full bg-custard" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {left < Math.min(costs.standardCost, costs.skillCost) ? (
        <p className="rounded-2xl border-2 border-dashed border-custard/60 px-4 py-3 text-center text-sm">
          今天的體力用完了，明天再來。
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="lg"
            disabled={disabled || left < costs.standardCost}
            onClick={() => onAttack("standard")}
          >
            {coolLeft > 0 ? `${coolLeft} 秒` : "普通攻擊"}
            <span className="font-normal opacity-80 tabular-nums">−{costs.standardCost}</span>
          </Button>
          <Button
            size="lg"
            variant="outline"
            title={costs.skillDescription}
            disabled={disabled || left < costs.skillCost}
            onClick={() => onAttack("skill")}
            className="border-custard bg-transparent text-custard hover:bg-custard/10 hover:text-custard dark:border-custard dark:bg-transparent"
          >
            {coolLeft > 0 ? `${coolLeft} 秒` : costs.skillName}
            <span className="font-normal opacity-80 tabular-nums">−{costs.skillCost}</span>
          </Button>
        </div>
      )}
      {hits > 0 && (
        <p className="text-center text-xs text-stage-foreground/70">普通攻擊還能出 {hits} 次</p>
      )}
    </div>
  );
}

// 出手結果的小票：傷害、得分、接到／留下的效果、升級、擊破。只給自己看。
function Receipt({ r }: { r: WorldBossAttackResult }) {
  const a = r.attack;
  const gained = (BigInt(a.scoreGained.direct) + BigInt(a.scoreGained.relay)).toString();
  const lines: string[] = [];
  if (a.consumedEffect) {
    const who = a.consumedEffect.sourceDisplayName ?? "隊友";
    lines.push(
      a.consumedEffect.type === "banner"
        ? `接到 ${who} 的鼓舞旗，多拿 ${fmt(a.scoreGained.relay)} 分`
        : `引爆 ${who} 的封印，多打 ${fmt(a.effectDamage)} 傷害`
    );
  }
  if (a.overkillDamage !== "0") lines.push(`溢出 ${fmt(a.overkillDamage)} 傷害，照樣算分`);
  if (a.createdEffect) {
    lines.push(`留下${EFFECT_NAME[a.createdEffect.type]}（${fmt(a.createdEffect.value)}）給下一位`);
  }
  if (a.levelResult?.levelUp) lines.push(`升到 Lv.${a.levelResult.newLevel}`);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      role="status"
      className="rounded-t-md rounded-b-2xl bg-slot px-4 py-3 text-foreground"
    >
      {a.cleared && (
        <p className="font-heading text-lg font-black text-cherry">
          {a.cycleAdvanced
            ? `第 ${a.attackedCycleNo} 輪五王全滅，進入第 ${a.attackedCycleNo + 1} 輪`
            : `擊破 ${a.boss.position} 號 ${a.boss.name}`}
        </p>
      )}
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-heading text-2xl font-black tabular-nums">
          {fmt(a.effectiveDamage)}
          <span className="ml-1 text-sm font-bold">傷害</span>
        </span>
        <span className="font-heading font-black tabular-nums text-cherry">+{fmt(gained)} 分</span>
      </p>
      {lines.length > 0 && (
        <ul className="mt-1 grid gap-0.5 text-sm">
          {lines.map(l => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}
