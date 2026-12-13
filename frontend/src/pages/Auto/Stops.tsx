import { useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import FilterChips from "@/components/FilterChips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { AutoMatchDay, AutoPreference, MatchPreference } from "@/types/api";
import { GACHA_MODES, clock, matchSummary, msTo21, stones } from "./meta";

type Patch = Partial<
  Pick<
    AutoPreference,
    | "auto_daily_gacha"
    | "auto_daily_gacha_mode"
    | "auto_janken_fate"
    | "auto_janken_fate_with_bet"
    | "auto_world_boss"
    | "auto_world_boss_mode"
  >
>;

// 時間軸上的一站：左邊時間、中間圓點、右邊卡片
export function Stop({
  time,
  dim = false,
  children,
}: {
  time: string;
  dim?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="relative grid grid-cols-[3rem_minmax(0,1fr)] gap-x-6">
      <span className="pt-3 text-right font-heading text-sm font-black text-custard tabular-nums">
        {time}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-4 left-[3.75rem] size-3 -translate-x-1/2 rounded-full ring-4 ring-stage",
          dim ? "bg-stage-foreground/30" : "bg-custard"
        )}
      />
      <div
        className={cn(
          "rounded-2xl p-3 transition-colors",
          dim
            ? "bg-stage-foreground/10 text-stage-foreground/70 [&_.text-muted-foreground]:text-stage-foreground/55"
            : "bg-background text-foreground"
        )}
      >
        {children}
      </div>
    </li>
  );
}

export function Timeline({ children }: { children: React.ReactNode }) {
  return (
    <ol className="relative grid gap-3">
      <span
        aria-hidden="true"
        className="absolute top-3 bottom-3 left-[3.75rem] border-l-2 border-dashed border-custard/35"
      />
      {children}
    </ol>
  );
}

function Row({
  title,
  hint,
  checked,
  disabled,
  onChange,
  sub = false,
}: {
  title: string;
  hint?: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  sub?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-3", sub ? "min-h-11 pl-3" : "min-h-11")}>
      <div className="min-w-0 flex-1">
        <p className={sub ? "text-sm" : "font-heading font-bold"}>{title}</p>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <Switch
        size="lg"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={title}
      />
    </div>
  );
}

export function Result({ chip, text, win }: { chip?: string; text: string; win?: boolean }) {
  return (
    <p className="mt-2 flex items-start gap-2 border-t-2 border-dashed border-caramel-soft pt-2 text-sm">
      {chip && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 font-heading text-xs font-bold",
            win ? "bg-cherry text-primary-foreground" : "bg-stage-foreground/15"
          )}
        >
          {chip}
        </span>
      )}
      <span>{text}</span>
    </p>
  );
}

export function FateStop({
  p,
  patch,
  count,
}: {
  p: AutoPreference;
  patch: (f: Patch) => void;
  count: number;
}) {
  const ok = p.entitlements.auto_janken_fate;
  const on = ok && p.auto_janken_fate === 1;
  return (
    <Stop time="隨時" dim={!on}>
      <Row
        title="被挑戰時自動出拳"
        checked={on}
        disabled={!ok && !on}
        onChange={v => patch({ auto_janken_fate: v ? 1 : 0 })}
      />
      <Row
        sub
        title="有賭注的也代打"
        hint={ok ? "先把賭注押上，女神石不夠就不代打" : undefined}
        checked={on && p.auto_janken_fate_with_bet === 1}
        disabled={!on}
        onChange={v => patch({ auto_janken_fate_with_bet: v ? 1 : 0 })}
      />
      {count > 0 && <Result text={`今天代出 ${count} 次`} />}
    </Stop>
  );
}

const MATCH_ERRORS: Record<string, string> = {
  subscription_required: "需要有效的月卡 Plus 才能開啟",
  invalid_cap: "下注上限格式不正確",
};
const CAP_MAX = 4294967295;

export function MatchStop({
  match,
  bet,
  today,
  now,
  onSaved,
}: {
  match: MatchPreference;
  bet: MatchPreference;
  today: AutoMatchDay | null;
  now: number;
  onSaved: (kind: "match" | "match-bet", v: MatchPreference) => void;
}) {
  const [dialog, setDialog] = useState<"match" | "bet" | null>(null);
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const put = async (kind: "match" | "match-bet", body: object) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.put<MatchPreference>(`/api/auto-preference/${kind}`, body, {
        skipForbiddenRedirect: true,
      });
      onSaved(kind, r.data);
      setDialog(null);
    } catch (err) {
      const msg = MATCH_ERRORS[apiError(err).message ?? ""] ?? "沒存成，請稍後再試";
      if (dialog) setError(msg);
      else toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const openBet = () => {
    setCap(bet.cap ? String(bet.cap) : "");
    setError(null);
    setDialog("bet");
  };
  const capOk = /^\d+$/.test(cap) && Number(cap) > 0 && Number(cap) <= CAP_MAX;
  const paused = (p: MatchPreference) =>
    p.enabled && !p.effective ? "訂閱過期，暫停中" : undefined;
  const s = today && matchSummary(today);
  const waiting = today?.status === "not_executed" && today.reason === "waiting_for_schedule";

  return (
    <Stop time="21:00" dim={!match.effective}>
      <Row
        title="自動配對猜拳"
        hint={paused(match)}
        checked={match.enabled}
        disabled={busy || (!match.eligible && !match.enabled)}
        onChange={v => {
          if (v) {
            setError(null);
            setDialog("match");
          } else put("match", { enabled: false });
        }}
      />
      <Row
        sub
        title="同意下注"
        hint={
          paused(bet) ??
          (bet.enabled ? (
            <span className="mt-1 flex items-center gap-2">
              上限 {stones(bet.cap ?? 0)}
              <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={openBet}>
                修改
              </Button>
            </span>
          ) : bet.eligible ? (
            "雙方都同意才下注，取兩人上限較低的"
          ) : undefined)
        }
        checked={bet.enabled}
        disabled={busy || (!bet.eligible && !bet.enabled)}
        onChange={v => (v ? openBet() : put("match-bet", { enabled: false }))}
      />
      {match.enabled && waiting && <Result chip="等待中" text={`還有 ${clock(msTo21(now))}`} />}
      {match.enabled && s && !waiting && <Result chip={s.chip} text={s.text} win={s.win} />}

      <ConfirmDialog
        open={dialog === "match"}
        onOpenChange={o => !o && setDialog(null)}
        title="開啟自動配對"
        description="每天 21:00 全站配對一次，雙方出拳由系統隨機決定。"
        confirmText="我同意"
        busy={busy}
        error={error}
        onConfirm={() => put("match", { enabled: true, acknowledged: true })}
      >
        <ul className="grid list-disc gap-1 pl-5 text-sm">
          <li>對手會看到你的暱稱和頭像，看不到 ID 或群組</li>
          <li>結果只在這頁看，不會發到群組</li>
          <li>每天最多一場，不佔手動猜拳的次數</li>
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "bet"}
        onOpenChange={o => !o && setDialog(null)}
        title="同意下注"
        description="雙方都同意才下注，金額取兩人上限較低的那個；任一方女神石不夠，這場就不下注。"
        confirmText={bet.enabled ? "儲存上限" : "同意並開啟"}
        busy={busy}
        disabled={!capOk}
        error={error ?? (cap && !capOk ? "請輸入大於 0 的整數" : null)}
        onConfirm={() => put("match-bet", { enabled: true, acknowledged: true, cap: Number(cap) })}
      >
        <label className="grid gap-1.5 text-sm">
          下注上限（女神石）
          <Input
            inputMode="numeric"
            value={cap}
            onChange={e => setCap(e.target.value.trim())}
            placeholder="例如 500"
          />
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          贏的人拿走賭注扣 10% 手續費；對手的上限和餘額你看不到。
        </p>
      </ConfirmDialog>
    </Stop>
  );
}

export function BossStop({
  p,
  patch,
  result,
}: {
  p: AutoPreference;
  patch: (f: Patch) => void;
  result: string | null;
}) {
  const ok = p.entitlements.auto_world_boss;
  // 沒偏好列時後端回 1，但沒訂閱就不會打，畫成關的
  const on = ok && p.auto_world_boss === 1;
  const ctx = p.world_boss_context;
  return (
    <Stop time="23:30" dim={!on}>
      <Row
        title="世界王自動攻擊"
        hint={
          ok
            ? ctx
              ? `用完今天剩下的額度（每天 ${ctx.daily_cost_limit}）`
              : "用完今天剩下的額度"
            : undefined
        }
        checked={on}
        disabled={!ok && !on}
        onChange={v => patch({ auto_world_boss: v ? 1 : 0 })}
      />
      {on && (
        <div className="mt-1">
          <FilterChips
            label="攻擊方式"
            wrap
            value={p.auto_world_boss_mode}
            onChange={m => patch({ auto_world_boss_mode: m })}
            chips={[
              { key: "standard", label: ctx ? `普通攻擊，每次 ${ctx.standard_cost}` : "普通攻擊" },
              {
                key: "skill",
                label: ctx ? `${ctx.skill_name}，每次 ${ctx.skill_cost}` : "技能攻擊",
              },
            ]}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">額度不夠放技能時改用普通攻擊。</p>
        </div>
      )}
      {result && <Result chip="完成" text={result} />}
    </Stop>
  );
}

export function GachaStop({
  p,
  patch,
  result,
}: {
  p: AutoPreference;
  patch: (f: Patch) => void;
  result: { chip: string; text: string } | null;
}) {
  const ok = p.entitlements.auto_daily_gacha;
  const on = ok && p.auto_daily_gacha === 1;
  const g = p.gacha_context;
  const mode = p.auto_daily_gacha_mode;
  const cost = g.costs[mode] ?? 0;
  const total = cost * g.daily_quota.total;
  return (
    <Stop time="23:50" dim={!on}>
      <Row
        title={`自動抽卡 ×${g.daily_quota.total}`}
        hint={ok ? "抽今天還沒用掉的次數" : undefined}
        checked={on}
        disabled={!ok && !on}
        onChange={v => patch({ auto_daily_gacha: v ? 1 : 0 })}
      />
      {on && (
        <div className="mt-1 grid gap-1.5">
          <FilterChips
            label="抽卡方式"
            wrap
            value={mode}
            onChange={m => patch({ auto_daily_gacha_mode: m })}
            chips={GACHA_MODES.map(m => ({ key: m.key, label: m.label }))}
          />
          <p className="text-xs text-muted-foreground">
            {mode === "europe" && !g.europe_banner_active
              ? "現在沒有歐洲活動，會照普通抽。"
              : cost === 0
                ? "免費。"
                : `每次 ${stones(cost)}，今晚最多 ${stones(total)}${
                    total > g.stone_balance ? "；女神石不夠的那幾次會改成普通抽" : ""
                  }。`}
          </p>
        </div>
      )}
      {result && <Result chip={result.chip} text={result.text} />}
    </Stop>
  );
}

export function LockNote() {
  return (
    <div className="rounded-2xl bg-custard p-4 text-on-custard">
      <p className="font-heading font-bold">月卡 Plus 才能用</p>
      <p className="mt-1 text-sm">每晚自動抽卡、出刀、配對猜拳。訂閱到期會暫停，續訂就恢復。</p>
    </div>
  );
}
