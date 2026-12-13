import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { cn } from "@/lib/utils";
import type { RaceRunner } from "@/types/api";
import Avatar from "./Avatar";
import { payoutRate, rateLabel, stones } from "./meta";

const PRESETS = [100, 500, 1000, 5000];

export interface BetRules {
  minAmount: number;
  maxAmount: number;
  feeRate: number;
}

// 下注單：選金額、看贏了大概拿回多少，按下才扣女神石。
export default function BetDialog({
  runner,
  onClose,
  pool,
  rules,
  stake,
  balance,
  onPlace,
}: {
  runner: RaceRunner | null;
  onClose: () => void;
  pool: { by: Map<number, number>; total: number };
  rules: BetRules;
  /** 我已經押在這位身上的 */
  stake: number;
  balance: number | null;
  /** 成功回 null，失敗回錯誤訊息 */
  onPlace: (r: RaceRunner, amount: number) => Promise<string | null>;
}) {
  const [raw, setRaw] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 關閉動畫期間 runner 已經是 null，留著上一位
  const [last, setLast] = useState(runner);
  if (runner && runner !== last) setLast(runner);
  const r = runner ?? last;

  const amount = /^\d+$/.test(raw) ? Number(raw) : 0;
  const cap = Math.min(rules.maxAmount, balance ?? rules.maxAmount);
  const problem =
    amount < rules.minAmount
      ? `最少押 ${rules.minAmount} 顆`
      : balance !== null && amount > balance
        ? "女神石不夠"
        : amount > rules.maxAmount
          ? `最多押 ${rules.maxAmount.toLocaleString()} 顆`
          : null;

  if (!r) return null;
  const mine = pool.by.get(r.id) ?? 0;
  const rate = payoutRate(pool.total, mine, rules.feeRate);
  const back =
    amount > 0
      ? Math.floor(
          ((pool.total + amount) * (1 - rules.feeRate) * (stake + amount)) / (mine + amount)
        )
      : 0;

  const close = (open: boolean) => {
    if (open) return;
    setError(null);
    onClose();
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await onPlace(r, amount);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <ConfirmDialog
      open={!!runner}
      onOpenChange={close}
      title={`押 ${r.character_name}`}
      confirmText={problem ? "押注" : `押 ${stones(amount)}`}
      onConfirm={submit}
      busy={busy}
      disabled={!!problem}
      error={error}
    >
      <div className="grid gap-4">
        <div className="flex items-center gap-3">
          <Avatar
            src={r.avatar_url}
            name={r.character_name}
            className="size-14 border-2 border-caramel"
          />
          <dl className="grid flex-1 grid-cols-2 gap-x-3 text-sm">
            <dt className="text-muted-foreground">現在賠率</dt>
            <dd className="text-right font-heading font-black tabular-nums">
              {rate ? rateLabel(rate) : "還沒人押"}
            </dd>
            <dt className="text-muted-foreground">大家押了</dt>
            <dd className="text-right tabular-nums">{stones(mine)}</dd>
            {stake > 0 && (
              <>
                <dt className="text-muted-foreground">其中你押了</dt>
                <dd className="text-right font-bold text-cherry tabular-nums">{stones(stake)}</dd>
              </>
            )}
          </dl>
        </div>

        <div className="grid gap-2">
          <label
            htmlFor="race-amount"
            className="flex items-baseline justify-between text-sm font-bold"
          >
            押多少
            {balance !== null && (
              <span className="font-normal text-muted-foreground tabular-nums">
                餘額 {stones(balance)}
              </span>
            )}
          </label>
          <input
            id="race-amount"
            inputMode="numeric"
            autoComplete="off"
            value={raw}
            onChange={e => setRaw(e.target.value.replace(/\D/g, "").slice(0, 9))}
            aria-invalid={!!problem}
            aria-describedby="race-amount-hint"
            className="h-12 w-full rounded-xl border-2 border-caramel bg-background px-3 text-right font-heading text-xl font-black tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          />
          <div role="group" aria-label="快速金額" className="flex flex-wrap gap-2">
            {PRESETS.map(n => (
              <button
                key={n}
                type="button"
                disabled={n > cap}
                aria-pressed={amount === n}
                onClick={() => setRaw(String(n))}
                className={cn(
                  "min-h-11 rounded-full border-2 px-3 text-sm font-bold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40",
                  amount === n
                    ? "border-caramel bg-caramel text-custard dark:border-custard dark:bg-custard dark:text-on-custard"
                    : "border-caramel-soft hover:border-caramel"
                )}
              >
                {n.toLocaleString()}
              </button>
            ))}
            {balance !== null && balance >= rules.minAmount && (
              <button
                type="button"
                aria-pressed={amount === cap}
                onClick={() => setRaw(String(cap))}
                className={cn(
                  "min-h-11 rounded-full border-2 px-3 text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  amount === cap
                    ? "border-cherry bg-cherry text-primary-foreground"
                    : "border-cherry/50 text-cherry hover:border-cherry"
                )}
              >
                全押
              </button>
            )}
          </div>
          <p id="race-amount-hint" aria-live="polite" className="min-h-5 text-sm">
            {problem ? (
              <span className="text-destructive">{problem}</span>
            ) : (
              <>
                跑第一的話，你拿回約{" "}
                <b className="font-heading text-cherry tabular-nums">{stones(back)}</b>
              </>
            )}
          </p>
        </div>
      </div>
    </ConfirmDialog>
  );
}
