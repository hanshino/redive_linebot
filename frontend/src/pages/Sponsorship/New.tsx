import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { LockIcon, MinusIcon, PlusIcon } from "lucide-react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import useApiData, { type ApiData } from "@/hooks/useApiData";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { dateTimeLabel } from "@/lib/date";
import { cn } from "@/lib/utils";
import type {
  SponsorPlayerHit,
  SponsorshipCreated,
  SponsorshipPage,
  SubscribeCardOption,
} from "@/types/api";
import PlayerSearch from "./PlayerSearch";
import { Receipt, Serials } from "./Record";
import { field, frame, Meta, Money, PlayerLine } from "./parts";
import { BASE, errorMessage, fmtAmount, get, localInputNow, playerName } from "./format";

// 登記一筆贊助：填單 → 對收據 → 送出。
// 冪等：進確認時產生一次 requestId 並凍結內容；送出過但結果不明（逾時、斷線、5xx）只能用同一個
// requestId 重送或回帳本核對，絕不換 key 重填——否則可能重複入帳。只有後端明確回 400（沒寫入）
// 才能回去改。

const AMOUNT_RE = /^\d{1,10}(\.\d{1,2})?$/;
const MAX_CARD_COUNT = 100;
const PAYMENTS = ["銀行轉帳", "LINE Pay", "街口支付", "現金"];

interface Form {
  type: "new" | "history";
  issue: boolean;
  player: SponsorPlayerHit | null;
  amount: string;
  receivedAt: string;
  payment: string;
  paymentOther: string;
  externalRef: string;
  note: string;
  cardKey: string;
  cardCount: number;
}
type Errors = Partial<Record<"player" | "amount" | "receivedAt" | "cardKey" | "cardCount", string>>;

const emptyForm = (): Form => ({
  type: "new",
  issue: false,
  player: null,
  amount: "",
  receivedAt: localInputNow(),
  payment: "",
  paymentOther: "",
  externalRef: "",
  note: "",
  cardKey: "",
  cardCount: 1,
});

const orNull = (v: string) => (v.trim() ? v.trim() : null);
const issuing = (f: Form) => f.type === "new" && f.issue;
const paymentOf = (f: Form) => (f.payment === "other" ? orNull(f.paymentOther) : orNull(f.payment));

function validate(f: Form): Errors {
  const e: Errors = {};
  if (f.type === "new" && !f.player) e.player = "新贊助要先選玩家";
  const amt = f.amount.trim();
  if (!amt) e.amount = "請填金額";
  else if (!AMOUNT_RE.test(amt)) e.amount = "正數，最多兩位小數";
  else if (Number(amt) <= 0) e.amount = "要大於 0";
  if (!f.receivedAt || Number.isNaN(new Date(f.receivedAt).getTime()))
    e.receivedAt = "請填入帳時間";
  if (issuing(f)) {
    if (!f.cardKey) e.cardKey = "選一種卡";
    if (!Number.isInteger(f.cardCount) || f.cardCount < 1 || f.cardCount > MAX_CARD_COUNT)
      e.cardCount = `1 到 ${MAX_CARD_COUNT} 張`;
  }
  return e;
}

function toPayload(f: Form) {
  return {
    type: f.type,
    user_id: f.player ? f.player.id : null,
    currency: "TWD",
    amount: f.amount.trim(),
    received_at: new Date(f.receivedAt).toISOString(),
    payment_method: paymentOf(f),
    external_ref: orNull(f.externalRef),
    note: orNull(f.note),
    card_key: issuing(f) ? f.cardKey : null,
    card_count: issuing(f) ? f.cardCount : 0,
  };
}
type Payload = ReturnType<typeof toPayload>;

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `r-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function Field({
  label,
  error,
  children,
  htmlFor,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="font-heading text-sm font-bold">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function TypeChoice({
  value,
  onChange,
}: {
  value: Form["type"];
  onChange: (v: Form["type"]) => void;
}) {
  return (
    <div role="group" aria-label="登記類型" className="grid grid-cols-2 gap-2">
      {(
        [
          ["new", "新贊助"],
          ["history", "歷史補登"],
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "min-h-12 rounded-2xl border-2 font-heading font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === k
              ? "border-caramel bg-caramel text-custard dark:border-custard dark:bg-custard dark:text-on-custard"
              : "border-caramel-soft text-muted-foreground hover:border-caramel hover:text-foreground active:bg-muted"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function FormStep({
  form,
  setForm,
  errors,
  cards,
  onNext,
}: {
  form: Form;
  setForm: (fn: (f: Form) => Form) => void;
  errors: Errors;
  cards: ApiData<SubscribeCardOption[]>;
  onNext: () => void;
}) {
  const ids = {
    amount: useId(),
    at: useId(),
    ref: useId(),
    note: useId(),
    other: useId(),
    count: useId(),
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));

  return (
    <form
      noValidate
      onSubmit={e => {
        e.preventDefault();
        onNext();
      }}
      className={cn(frame, "grid gap-5 p-4 md:p-6")}
    >
      <TypeChoice
        value={form.type}
        onChange={v => setForm(f => ({ ...f, type: v, issue: v === "history" ? false : f.issue }))}
      />

      <Field label={form.type === "new" ? "玩家" : "玩家（可之後再綁）"} error={errors.player}>
        {form.player ? (
          <PlayerLine
            player={form.player}
            trailing={
              <Button type="button" variant="ghost" size="sm" onClick={() => set("player", null)}>
                換人
              </Button>
            }
          />
        ) : (
          <PlayerSearch label="玩家" invalid={!!errors.player} onPick={p => set("player", p)} />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="金額" error={errors.amount} htmlFor={ids.amount}>
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
            >
              NT$
            </span>
            <input
              id={ids.amount}
              aria-label="金額"
              inputMode="decimal"
              autoComplete="off"
              value={form.amount}
              onChange={e => set("amount", e.target.value)}
              aria-invalid={!!errors.amount || undefined}
              className={cn(field, "w-full pl-12 font-heading text-lg font-bold tabular-nums")}
            />
          </div>
        </Field>
        <Field label="入帳時間" error={errors.receivedAt} htmlFor={ids.at}>
          <input
            id={ids.at}
            type="datetime-local"
            value={form.receivedAt}
            onChange={e => set("receivedAt", e.target.value)}
            aria-invalid={!!errors.receivedAt || undefined}
            className={cn(field, "w-full")}
          />
        </Field>
      </div>

      <div className="grid gap-1.5">
        <span className="font-heading text-sm font-bold">付款方式</span>
        <FilterChips
          label="付款方式"
          wrap
          value={form.payment}
          onChange={v => set("payment", v)}
          chips={[
            { key: "", label: "不填" },
            ...PAYMENTS.map(p => ({ key: p, label: p })),
            { key: "other", label: "其他" },
          ]}
        />
        {form.payment === "other" && (
          <input
            aria-label="其他付款方式"
            id={ids.other}
            maxLength={50}
            value={form.paymentOther}
            onChange={e => set("paymentOther", e.target.value)}
            className={cn(field, "mt-1 w-full")}
          />
        )}
      </div>

      <Field label="參考號" htmlFor={ids.ref}>
        <input
          id={ids.ref}
          maxLength={100}
          autoComplete="off"
          placeholder="轉帳末五碼、訂單編號"
          value={form.externalRef}
          onChange={e => set("externalRef", e.target.value)}
          className={cn(field, "w-full font-mono")}
        />
      </Field>

      <Field label="備註" htmlFor={ids.note}>
        <textarea
          id={ids.note}
          rows={2}
          value={form.note}
          onChange={e => set("note", e.target.value)}
          className={cn(field, "h-auto w-full py-2")}
        />
      </Field>

      {form.type === "new" && (
        <div className="grid gap-3 border-t-2 border-dashed border-caramel-soft pt-4">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="font-heading font-bold">附送訂閱卡序號</span>
            <Switch
              aria-label="附送訂閱卡序號"
              checked={form.issue}
              onCheckedChange={v => set("issue", v)}
            />
          </label>
          {form.issue && (
            <>
              {cards.loading && <Skeleton className="h-9 rounded-full" />}
              {cards.error && <LoadError message="卡種載入失敗。" onRetry={cards.reload} />}
              {cards.data && (
                <div className="grid gap-1.5">
                  <FilterChips
                    label="卡種"
                    wrap
                    value={form.cardKey}
                    onChange={v => set("cardKey", v)}
                    chips={cards.data.map(c => ({
                      key: c.key,
                      label: c.name,
                      count: `${c.duration} 天`,
                    }))}
                  />
                  {errors.cardKey && (
                    <p role="alert" className="text-sm text-destructive">
                      {errors.cardKey}
                    </p>
                  )}
                </div>
              )}
              <Field label="張數" error={errors.cardCount} htmlFor={ids.count}>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="少一張"
                    disabled={form.cardCount <= 1}
                    onClick={() => set("cardCount", Math.max(1, form.cardCount - 1))}
                  >
                    <MinusIcon />
                  </Button>
                  <input
                    id={ids.count}
                    inputMode="numeric"
                    value={form.cardCount}
                    onChange={e => set("cardCount", Number(e.target.value.replace(/\D/g, "")) || 0)}
                    aria-invalid={!!errors.cardCount || undefined}
                    className={cn(
                      field,
                      "w-20 text-center font-heading text-lg font-bold tabular-nums"
                    )}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="多一張"
                    disabled={form.cardCount >= MAX_CARD_COUNT}
                    onClick={() => set("cardCount", Math.min(MAX_CARD_COUNT, form.cardCount + 1))}
                  >
                    <PlusIcon />
                  </Button>
                </div>
              </Field>
            </>
          )}
        </div>
      )}

      <Button type="submit" size="lg" className="w-full sm:justify-self-end sm:w-auto">
        對一下收據
      </Button>
    </form>
  );
}

interface Snapshot {
  requestId: string;
  payload: Payload;
  player: SponsorPlayerHit | null;
  cardName: string | null;
}

const asReceipt = (p: Payload, player: SponsorPlayerHit | null) => ({
  type: p.type,
  amount: p.amount,
  receivedAt: p.received_at,
  paymentMethod: p.payment_method,
  externalRef: p.external_ref,
  note: p.note,
  cardCount: p.card_count,
  player,
});

export default function SponsorshipNew() {
  const navigate = useNavigate();
  const [form, setFormState] = useState<Form>(emptyForm);
  const [errors, setErrors] = useState<Errors>({});
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [result, setResult] = useState<SponsorshipCreated | null>(null);

  const cards = useApiData(
    () => get<{ items: SubscribeCardOption[] }>("/cards").then(r => r.items),
    issuing(form),
    []
  );
  // 送出前核對：最近 5 筆。沒載入成功不准送。
  const recent = useApiData(
    () => get<SponsorshipPage>("", { page: 1, perPage: 5 }).then(r => r.items),
    snapshot !== null && !result,
    [snapshot?.requestId]
  );

  useEffect(() => {
    document.title = "登記贊助";
  }, []);

  const step = result ? "done" : snapshot ? "confirm" : "form";
  const setForm = (fn: (f: Form) => Form) => {
    setFormState(fn);
    setErrors({});
  };

  const goConfirm = () => {
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) return;
    const card = cards.data?.find(c => c.key === form.cardKey);
    setSubmitError(null);
    setAttempted(false);
    setSnapshot({
      requestId: uid(),
      payload: toPayload(form),
      player: form.player,
      cardName: issuing(form) ? (card?.name ?? form.cardKey) : null,
    });
    window.scrollTo({ top: 0 });
  };

  const status = submitError ? apiError(submitError).status : undefined;
  const isValidation = status === 400;
  const isConflict = status === 409;
  const isUnknown = submitError !== null && !isValidation && !isConflict;
  // 還沒送出、或後端明確說沒寫入（400）才能回去改
  const canEdit = !attempted || isValidation;

  const submit = async () => {
    if (!snapshot || submitting || !recent.data) return;
    setSubmitting(true);
    setSubmitError(null);
    setAttempted(true);
    try {
      const r = await api.post<SponsorshipCreated>(
        `/api${BASE}`,
        { ...snapshot.payload, requestId: snapshot.requestId },
        { headers: { "Idempotency-Key": snapshot.requestId }, skipForbiddenRedirect: true }
      );
      setResult(r.data);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setFormState(emptyForm());
    setErrors({});
    setSnapshot(null);
    setAttempted(false);
    setSubmitError(null);
    setResult(null);
  };

  if (step === "done" && result && snapshot) {
    return (
      <div className="mx-auto grid max-w-xl gap-4 lg:max-w-4xl lg:grid-cols-2 lg:items-start lg:gap-x-8">
        <header className="lg:col-span-2">
          <h1 className="font-heading text-2xl font-black md:text-3xl">
            {result.created ? "登記好了" : "這筆之前就登記過"}
          </h1>
          {!result.created && (
            <p className="text-sm text-muted-foreground">下面是原本那筆，沒有重複入帳。</p>
          )}
        </header>
        <Receipt
          s={{ ...result.sponsorship, player: snapshot.player }}
          number={result.sponsorship.id}
          cardName={snapshot.cardName}
        />
        <div className="grid gap-4">
          {result.serialNumbers.length > 0 && (
            <Serials items={result.serialNumbers.map(serialNumber => ({ serialNumber }))} />
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => navigate(`${BASE}/${result.sponsorship.id}`)}>看這筆</Button>
            <Button variant="outline" onClick={reset}>
              再登記一筆
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (step === "confirm" && snapshot) {
    return (
      <div className="mx-auto grid max-w-xl gap-4 lg:max-w-4xl lg:grid-cols-2 lg:items-start lg:gap-x-8">
        <header className="lg:col-span-2">
          <h1 className="font-heading text-2xl font-black md:text-3xl">對一下收據</h1>
          <p className="text-sm text-muted-foreground">送出後不能修改或刪除。</p>
        </header>
        <Receipt s={asReceipt(snapshot.payload, snapshot.player)} cardName={snapshot.cardName} />

        <div className="grid gap-4">
          <section aria-label="最近 5 筆" className={cn(frame, "p-4")}>
            <h2 className="font-heading font-bold">帳本最近 5 筆</h2>
            <p className="text-xs text-muted-foreground">剛才送過又不確定？先看這裡有沒有。</p>
            <div className="mt-2">
              {recent.loading && <Skeleton className="h-28 rounded-xl" />}
              {recent.error && (
                <LoadError message="載入失敗，核對完才能送出。" onRetry={recent.reload} />
              )}
              {recent.data && recent.data.length === 0 && (
                <p className="py-2 text-sm text-muted-foreground">帳本還是空的。</p>
              )}
              {recent.data && recent.data.length > 0 && (
                <ul className="divide-y divide-dashed divide-caramel-soft text-sm">
                  {recent.data.map(s => (
                    <li key={s.id} className="flex min-h-10 items-center gap-2 py-1.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{playerName(s.player)}</span>
                        <Meta items={[dateTimeLabel(s.receivedAt), s.externalRef]} />
                      </span>
                      <Money value={s.amount} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {submitError !== null && (
            <div
              role="alert"
              className="grid gap-1 rounded-xl border-2 border-destructive/40 bg-destructive/5 px-3 py-2 text-sm"
            >
              <p className="font-bold">
                {isConflict
                  ? "這個識別碼送過別的內容"
                  : isValidation
                    ? "資料沒通過檢查"
                    : "不確定有沒有送到"}
              </p>
              <p>
                {isUnknown
                  ? "可能已經入帳了。只能按「用同一張重送」（不會重複入帳），或回帳本核對；不要重新填一張。"
                  : isConflict
                    ? "不要再送。回帳本確認這筆是否已入帳。"
                    : `${errorMessage(submitError)} 後端沒有寫入，可以回去改。`}
              </p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {canEdit ? (
              <Button
                variant="ghost"
                disabled={submitting}
                onClick={() => {
                  setSnapshot(null);
                  setSubmitError(null);
                  setAttempted(false);
                }}
              >
                回去改
              </Button>
            ) : (
              <Button variant="ghost" asChild>
                <Link to={BASE}>回帳本核對</Link>
              </Button>
            )}
            {!isConflict && !isValidation && (
              <Button size="lg" onClick={submit} disabled={submitting || !recent.data}>
                <LockIcon data-icon="inline-start" />
                {submitting
                  ? "送出中…"
                  : attempted
                    ? "用同一張重送"
                    : `送出 NT$ ${fmtAmount(snapshot.payload.amount)}`}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <h1 className="font-heading text-2xl font-black md:text-3xl">登記贊助</h1>
      <FormStep form={form} setForm={setForm} errors={errors} cards={cards} onNext={goConfirm} />
    </div>
  );
}
