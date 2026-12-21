import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { motion } from "motion/react";
import { CheckIcon, LockIcon, SproutIcon, SwordsIcon } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import api from "@/lib/api";
import { errorText } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { Blessing, PrestigeStatus, Trial } from "@/types/api";
import { BLESSING_ICONS, BUILD_NAMES, restrictionText, rewardText, timeLeft } from "./meta";

// 布丁塔：五次轉生 = 五層樓。蓋好的樓層寫著當時的試煉與祝福；
// 住的這一層展開：Lv.1 → Lv.100 的路、Lv.50 / Lv.100 兩道門，和這一輪該做的事。

const CAP = 5;
const TRIAL_GATE = 50;

const ERRORS: Record<string, string> = {
  ALREADY_ACTIVE: "已經有進行中的試煉了。",
  ALREADY_PASSED: "這道試煉已經通過了。",
  PENDING_PRESTIGE: "要先完成轉生，才能挑下一道試煉。",
  LEVEL_GATE: "升到 Lv.50 才能挑試煉。",
  NOT_LEVEL_100: "要先升到 Lv.100 才能轉生。",
  NO_PASSED_TRIAL: "要先通過一道試煉。",
  BLESSING_ALREADY_OWNED: "你已經有這個祝福了。",
  NO_ACTIVE_TRIAL: "目前沒有進行中的試煉。",
  AWAKENED: "你已經覺醒，不能再轉生。",
};

interface Props {
  s: PrestigeStatus;
  now: number;
  onChanged: () => void;
}

export default function Tower({ s, now, onChanged }: Props) {
  const [done, setDone] = useState<{ count: number; name: string; awakened: boolean } | null>(null);
  const floors = Array.from({ length: CAP }, (_, i) => CAP - i);
  const current = s.awakened ? null : s.prestigeCount + 1;

  return (
    <section aria-label="轉生進度">
      {s.awakened && <Awakened s={s} />}
      <ol className="grid gap-2">
        {floors.map(f => {
          if (f === current)
            return (
              <li key={f}>
                <CurrentFloor
                  floor={f}
                  s={s}
                  now={now}
                  onChanged={onChanged}
                  onPrestiged={setDone}
                />
              </li>
            );
          const h = s.history[f - 1];
          if (h)
            return (
              <li
                key={f}
                className="flex items-center gap-3 rounded-2xl border border-custard/35 bg-custard/10 px-3 py-2.5 text-sm"
              >
                <span className="w-9 shrink-0 font-heading font-black text-custard">{f}F</span>
                <span className="min-w-0 flex-1 truncate">
                  {h.trialStar != null && `★${h.trialStar} ${h.trialName ?? ""}`}
                </span>
                <BlessingChip id={h.blessingId} name={h.blessingName} s={s} />
              </li>
            );
          // 還沒蓋的樓層併成一行，放在最上面
          if (f !== CAP) return null;
          return (
            <li
              key={f}
              className="rounded-2xl border border-dashed border-stage-foreground/30 px-3 py-2 text-sm text-stage-foreground/75"
            >
              上面還有 {CAP - (current ?? CAP)} 層，蓋到第 {CAP} 層就覺醒
            </li>
          );
        })}
      </ol>
      <Celebrate done={done} onClose={() => (setDone(null), onChanged())} />
    </section>
  );
}

function BlessingChip({ id, name, s }: { id: number; name: string | null; s: PrestigeStatus }) {
  const slug = s.ownedBlessingDetails.find(b => b.id === id)?.slug ?? "";
  const Icon = BLESSING_ICONS[slug] ?? SproutIcon;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-custard px-2.5 py-0.5 font-heading text-xs font-bold text-on-custard">
      <Icon aria-hidden="true" className="size-3.5" />
      {name}
    </span>
  );
}

function Awakened({ s }: { s: PrestigeStatus }) {
  return (
    <div className="mb-4 rounded-3xl bg-custard p-5 text-on-custard">
      <h2 className="font-heading text-2xl font-black">覺醒者</h2>
      <p className="mt-1 text-sm">五層都蓋好了。等級還能升，但上限維持 Lv.{s.maxLevel}。</p>
      {s.builds.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {s.builds.map(b => (
            <li
              key={b}
              className="rounded-full border-2 border-on-custard/60 px-3 py-0.5 font-heading text-sm font-bold"
            >
              {BUILD_NAMES[b] ?? b}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CurrentFloor({
  floor,
  s,
  now,
  onChanged,
  onPrestiged,
}: Props & {
  floor: number;
  onPrestiged: (d: { count: number; name: string; awakened: boolean }) => void;
}) {
  const lv = s.currentLevel;
  const toCap = s.levelCapExp != null ? Math.max(0, s.levelCapExp - s.currentExp) : null;
  const pending = s.hasUnconsumedPassedTrial
    ? s.passedTrials.find(t => s.unconsumedTrialIds.includes(t.id))
    : undefined;

  let body;
  if (pending && lv >= s.maxLevel)
    body = (
      <BlessingPicker
        s={s}
        trialLabel={`★${pending.star} ${pending.displayName}`}
        onPrestiged={onPrestiged}
      />
    );
  else if (pending)
    body = (
      <Note icon={<CheckIcon className="size-5 text-success" />}>
        ★{pending.star} {pending.displayName} 通過了。升到 Lv.{s.maxLevel} 就能選祝福、轉生。
      </Note>
    );
  else if (s.activeTrial) body = <TrialBox t={s.activeTrial} now={now} onChanged={onChanged} />;
  else if (lv < TRIAL_GATE)
    body = (
      <Note icon={<LockIcon className="size-5 text-muted-foreground" />}>
        Lv.{TRIAL_GATE} 開放試煉，還差 {TRIAL_GATE - lv} 級。
      </Note>
    );
  else body = <TrialPicker trials={s.availableTrials} onChanged={onChanged} />;

  return (
    <div className="rounded-3xl border-[3px] border-custard bg-background p-4 text-foreground">
      <div className="flex items-baseline justify-between">
        <h2 className="font-heading font-black">{floor}F 這一輪</h2>
        <p className="font-heading text-3xl font-black tabular-nums">Lv.{lv}</p>
      </div>
      <Climb level={lv} max={s.maxLevel} />
      <p className="mt-1 text-sm text-muted-foreground">
        {toCap == null
          ? null
          : toCap > 0
            ? `再 ${toCap.toLocaleString()} XP 到 Lv.${s.maxLevel}`
            : `到 Lv.${s.maxLevel} 了`}
      </p>
      <div className="mt-3">{body}</div>
    </div>
  );
}

// 等級軸是線性的 Lv.1–100（不是經驗值），兩道門的位置才看得懂
function Climb({ level, max }: { level: number; max: number }) {
  const at = (lv: number) => `${Math.min(100, (lv / max) * 100)}%`;
  return (
    <div
      role="progressbar"
      aria-label="等級"
      aria-valuenow={level}
      aria-valuemin={0}
      aria-valuemax={max}
      className="relative mt-3 h-16"
    >
      <div className="absolute inset-x-0 top-7 h-2 rounded-full bg-muted" />
      <div
        className="absolute top-7 left-0 h-2 rounded-full bg-custard"
        style={{ width: at(level) }}
      />
      {[
        [TRIAL_GATE, "試煉"],
        [max, "轉生"],
      ].map(([lv, label]) => (
        <div key={label} className="absolute top-5 h-6 w-0.5 bg-caramel" style={{ left: at(+lv) }}>
          <span
            className={cn(
              "absolute top-7 text-xs whitespace-nowrap text-foreground/75",
              lv === max ? "right-0" : "-translate-x-1/2"
            )}
          >
            Lv.{lv} {label}
          </span>
        </div>
      ))}
      <span
        aria-hidden="true"
        className="absolute top-0 grid size-8 -translate-x-1/2 place-items-center rounded-full border-[3px] border-background bg-miyako font-heading text-xs font-black text-on-miyako shadow"
        style={{ left: at(Math.max(level, 2)) }}
      >
        {level}
      </span>
    </div>
  );
}

function Note({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 border-t-2 border-dashed border-caramel-soft pt-3 text-sm">
      <span aria-hidden="true" className="shrink-0">
        {icon}
      </span>
      {children}
    </p>
  );
}

function TrialBox({
  t,
  now,
  onChanged,
}: {
  t: NonNullable<PrestigeStatus["activeTrial"]>;
  now: number;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pct = Math.min(100, Math.round((t.progress / t.requiredExp) * 100));
  const left = timeLeft(t.expiresAt, now);
  const facts = [
    restrictionText(t.restrictionMeta),
    rewardText(t.rewardMeta) && `通過得${rewardText(t.rewardMeta)}`,
  ].filter(Boolean);

  const forfeit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/prestige/trial/forfeit");
      setOpen(false);
      toast("已放棄試煉，經驗留在等級裡");
      onChanged();
    } catch (err) {
      setError(errorText(err, ERRORS, "放棄失敗，請稍後再試。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t-2 border-dashed border-caramel-soft pt-3">
      <div className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full"
          style={
            {
              background: `conic-gradient(var(--cherry) ${pct}%, var(--caramel-soft) 0)`,
            } as CSSProperties
          }
        >
          <span className="grid size-11 place-items-center rounded-full bg-background font-heading text-sm font-black">
            {pct}%
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-heading font-black">
            <SwordsIcon aria-hidden="true" className="size-4 text-cherry" />★{t.star}{" "}
            {t.displayName}
          </p>
          {facts.length > 0 && <p className="text-xs text-muted-foreground">{facts.join("，")}</p>}
          <p className="text-sm tabular-nums">
            {t.progress.toLocaleString()} / {t.requiredExp.toLocaleString()} XP
            {left && `，${left}`}
          </p>
        </div>
      </div>
      {!left && (
        <p
          role="alert"
          className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          期限到了。放棄之後可以重新挑戰。
        </p>
      )}
      <div className="mt-1 text-right">
        <Button
          variant="ghost"
          className="min-h-11 text-muted-foreground"
          onClick={() => (setError(null), setOpen(true))}
        >
          放棄試煉
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        title={`放棄 ★${t.star} ${t.displayName}？`}
        description={`已累積的 ${t.progress.toLocaleString()} XP 會留在等級裡，試煉進度歸零。之後可以再挑戰。`}
        confirmText="放棄"
        onConfirm={forfeit}
        busy={busy}
        error={error}
      />
    </div>
  );
}

function TrialPicker({ trials, onChanged }: { trials: Trial[]; onChanged: () => void }) {
  const [pick, setPick] = useState<Trial | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (trials.length === 0)
    return <Note icon={<CheckIcon className="size-5 text-success" />}>所有試煉都通過了。</Note>;

  const start = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/prestige/trial/start", { trialId: pick.id });
      setPick(null);
      onChanged();
    } catch (err) {
      setError(errorText(err, ERRORS, "無法開始試煉，請稍後再試。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 className="mb-2 font-heading font-black">挑一道試煉</h3>
      <ul className="grid gap-2">
        {trials.map(t => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => (setError(null), setPick(t))}
              className="grid w-full gap-0.5 rounded-xl border-2 border-caramel-soft bg-card px-3 py-2.5 text-left transition-colors hover:border-caramel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-slot"
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-heading font-black">
                  ★{t.star} {t.displayName}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  60 天 {t.requiredExp.toLocaleString()} XP
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {[
                  restrictionText(t.restrictionMeta),
                  rewardText(t.rewardMeta) && `通過得${rewardText(t.rewardMeta)}`,
                ]
                  .filter(Boolean)
                  .join("，")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={pick != null}
        onOpenChange={o => !o && setPick(null)}
        title={pick ? `挑戰 ★${pick.star} ${pick.displayName}？` : ""}
        description={
          pick
            ? `60 天內累積 ${pick.requiredExp.toLocaleString()} XP 就通過。沒達成算失敗，可以再挑戰。`
            : undefined
        }
        confirmText="開始挑戰"
        onConfirm={start}
        busy={busy}
        error={error}
      >
        {pick && (
          <ul className="grid gap-1 rounded-xl bg-slot px-3 py-2 text-sm">
            {restrictionText(pick.restrictionMeta) && (
              <li>限制：{restrictionText(pick.restrictionMeta)}</li>
            )}
            {rewardText(pick.rewardMeta) && <li>獎勵：{rewardText(pick.rewardMeta)}</li>}
          </ul>
        )}
      </ConfirmDialog>
    </div>
  );
}

function BlessingPicker({
  s,
  trialLabel,
  onPrestiged,
}: {
  s: PrestigeStatus;
  trialLabel: string;
  onPrestiged: (d: { count: number; name: string; awakened: boolean }) => void;
}) {
  const [pick, setPick] = useState<Blessing | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const final = s.prestigeCount === CAP - 1;

  const confirm = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ newPrestigeCount: number; awakened: boolean }>(
        "/api/prestige/prestige",
        {
          blessingId: pick.id,
        }
      );
      setOpen(false);
      onPrestiged({
        count: r.data.newPrestigeCount,
        name: pick.displayName,
        awakened: r.data.awakened,
      });
    } catch (err) {
      setError(errorText(err, ERRORS, "轉生失敗，請稍後再試。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 className="font-heading font-black">選一個祝福</h3>
      <p className="mb-2 text-sm text-muted-foreground">{trialLabel} 通過了。祝福永久疊加。</p>
      <div role="radiogroup" aria-label="祝福" className="grid grid-cols-2 gap-2">
        {s.availableBlessings.map(b => {
          const Icon = BLESSING_ICONS[b.slug] ?? SproutIcon;
          const on = pick?.id === b.id;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPick(b)}
              className={cn(
                "grid gap-1 rounded-xl border-2 bg-card p-3 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-slot",
                on
                  ? "border-primary shadow-[0_0_0_3px] shadow-primary/20"
                  : "border-caramel-soft hover:border-caramel"
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn("size-6", on ? "text-cherry" : "text-currency")}
              />
              <span className="font-heading text-sm font-black">{b.displayName}</span>
              <span className="text-muted-foreground">{b.description}</span>
            </button>
          );
        })}
      </div>
      <Button
        size="lg"
        className="mt-3 w-full"
        disabled={!pick}
        onClick={() => (setError(null), setTyped(""), setOpen(true))}
      >
        {pick ? `選「${pick.displayName}」並轉生` : "先選一個祝福"}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        title={final ? `最終祝福：${pick?.displayName}` : `選「${pick?.displayName}」並轉生？`}
        description={
          final
            ? "這是第五次轉生。選了之後進入覺醒，不能再轉生，五個祝福永久鎖定。"
            : "選了不能重來，等級回到 Lv.1。"
        }
        confirmText={final ? "確認覺醒" : "轉生"}
        disabled={final && typed.trim() !== pick?.displayName}
        onConfirm={confirm}
        busy={busy}
        error={error}
      >
        {final && (
          <label className="grid gap-1.5 text-sm">
            輸入「{pick?.displayName}」確認
            <Input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
      </ConfirmDialog>
    </div>
  );
}

function Celebrate({
  done,
  onClose,
}: {
  done: { count: number; name: string; awakened: boolean } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={done != null} onOpenChange={o => !o && onClose()}>
      <DialogContent className="rounded-[24px] border-2 border-caramel text-center sm:max-w-sm">
        <motion.div
          initial={{ scale: 1.6, rotate: -24, opacity: 0 }}
          animate={{ scale: 1, rotate: -10, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 18 }}
          className="mx-auto mt-2 grid size-36 place-items-center rounded-full border-[5px] border-cherry font-heading text-xl leading-tight font-black text-cherry"
        >
          <span>
            {done?.name}
            <br />
            {done?.count}F
          </span>
        </motion.div>
        <DialogTitle className="font-heading text-2xl font-black">
          {done?.awakened ? "覺醒完成" : `第 ${done?.count} 層蓋好了`}
        </DialogTitle>
        <DialogDescription>
          {done?.awakened ? "五個祝福已永久鎖定。" : "祝福永久生效，等級從 Lv.1 重新開始。"}
        </DialogDescription>
        <Button size="lg" onClick={onClose}>
          繼續
        </Button>
      </DialogContent>
    </Dialog>
  );
}
