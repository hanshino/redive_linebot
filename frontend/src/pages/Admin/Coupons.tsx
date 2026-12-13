import { useEffect, useMemo, useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import useAdminAccess from "./access";
import { adminGet, adminSend, sendOrThrow, useAdminList, useSave } from "./api";
import { fromTaipeiInput, phaseOf, shortDateTime, toTaipeiInput } from "./time";
import type { Coupon, CouponDetail } from "./types";
import {
  EditorSheet,
  Field,
  Ledger,
  LedgerEmpty,
  LedgerRow,
  LedgerSkeleton,
  SearchBox,
  SectionBar,
  Tag,
} from "./ui";
import { fieldCls } from "./shared";

const PHASE = {
  live: { tone: "live", label: "進行中" },
  upcoming: { tone: "soon", label: "尚未開始" },
  ended: { tone: "off", label: "已結束" },
} as const;
type PhaseKey = keyof typeof PHASE | "all";

const COLS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(0,1fr)_14rem_6rem_5rem]";

function rewardOf(c: Coupon) {
  const r = typeof c.reward === "string" ? safeJson(c.reward) : c.reward;
  return Number(r?.value) || 0;
}
function safeJson(s: string) {
  try {
    return JSON.parse(s) as { value?: number };
  } catch {
    return null;
  }
}

type Editing = { mode: "new" } | { mode: "edit"; coupon: Coupon } | null;

export default function AdminCoupons() {
  const { canWrite } = useAdminAccess();
  const writable = canWrite("coupons");
  const coupons = useAdminList<Coupon>("/api/admin/coupons");
  const [q, setQ] = useState("");
  const [phase, setPhase] = useState<PhaseKey>("all");
  const [editing, setEditing] = useState<Editing>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.title = "優惠券 · 後台";
  }, []);

  const list = coupons.list;
  const withPhase = useMemo(
    () => (list ?? []).map(c => ({ c, p: phaseOf(c.start_at, c.end_at) })),
    [list]
  );
  const rows = withPhase.filter(
    ({ c, p }) =>
      (phase === "all" || p === phase) && c.code.toLowerCase().includes(q.trim().toLowerCase())
  );
  const count = (k: keyof typeof PHASE) =>
    list ? withPhase.filter(x => x.p === k).length : undefined;

  const show = (e: Editing) => {
    setEditing(e);
    setOpen(true);
  };

  return (
    <div>
      <SectionBar title="優惠券" count={list?.length} readOnly={!writable}>
        <SearchBox value={q} onChange={setQ} label="搜尋兌換碼" />
        {writable && (
          <Button onClick={() => show({ mode: "new" })}>
            <PlusIcon aria-hidden="true" />
            新增優惠券
          </Button>
        )}
      </SectionBar>
      <div className="mb-3">
        <FilterChips
          label="狀態"
          value={phase}
          onChange={setPhase}
          chips={[
            { key: "all", label: "全部", count: list?.length },
            { key: "live", label: PHASE.live.label, count: count("live") },
            { key: "upcoming", label: PHASE.upcoming.label, count: count("upcoming") },
            { key: "ended", label: PHASE.ended.label, count: count("ended") },
          ]}
        />
      </div>

      {coupons.error ? (
        <LoadError message="優惠券載入失敗。" onRetry={coupons.reload} />
      ) : !list ? (
        <LedgerSkeleton />
      ) : (
        <Ledger
          head={
            <div className={cn(COLS, "pr-7")}>
              <span>兌換碼</span>
              <span>期間</span>
              <span className="text-right">女神石</span>
              <span className="text-right">已領</span>
            </div>
          }
        >
          {rows.length === 0 && (
            <LedgerEmpty>{list.length ? "沒有符合的優惠券" : "還沒有優惠券"}</LedgerEmpty>
          )}
          {rows.map(({ c, p }) => (
            <LedgerRow
              key={c.id}
              label={`查看優惠券 ${c.code}`}
              active={open && editing?.mode === "edit" && editing.coupon.id === c.id}
              onClick={() => show({ mode: "edit", coupon: c })}
            >
              <div className={COLS}>
                <p className="flex min-w-0 items-center gap-2">
                  <Tag tone={PHASE[p].tone}>{PHASE[p].label}</Tag>
                  <span className="truncate font-mono font-bold">{c.code}</span>
                </p>
                <span className="flex gap-2 text-right text-sm tabular-nums md:hidden">
                  <span>{rewardOf(c).toLocaleString()} 石</span>
                  <span className="text-muted-foreground">{c.redeemedCount} 人</span>
                </span>
                <span className="col-span-2 text-xs text-muted-foreground tabular-nums md:col-span-1 md:text-sm">
                  {shortDateTime(c.start_at)} ～ {shortDateTime(c.end_at)}
                </span>
                <span className="hidden text-right font-heading font-bold tabular-nums md:block">
                  {rewardOf(c).toLocaleString()}
                </span>
                <span className="hidden text-right font-heading font-bold tabular-nums md:block">
                  {c.redeemedCount}
                </span>
              </div>
            </LedgerRow>
          ))}
        </Ledger>
      )}

      {editing && (
        <CouponEditor
          key={editing.mode === "edit" ? editing.coupon.id : "new"}
          open={open}
          coupon={editing.mode === "edit" ? editing.coupon : null}
          readOnly={!writable}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            await coupons.refresh().catch(() => toast.error("已儲存，但列表沒更新，請重新整理"));
          }}
        />
      )}
    </div>
  );
}

function CouponEditor({
  open,
  coupon,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  coupon: Coupon | null;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const detail = useApiData(
    () => adminGet<CouponDetail>(`/api/admin/coupons/${coupon?.id}`),
    Boolean(coupon),
    [coupon?.id]
  );
  const [f, setF] = useState(() => ({
    code: coupon?.code ?? "",
    start: toTaipeiInput(coupon?.start_at),
    end: toTaipeiInput(coupon?.end_at),
    reward: coupon ? String(rewardOf(coupon)) : "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();
  const set = (k: keyof typeof f) => (v: string) => {
    setF(prev => ({ ...prev, [k]: v }));
    setErrors(prev => ({ ...prev, [k]: "" }));
  };
  const locked = Boolean(coupon && coupon.redeemedCount > 0);

  const submit = async () => {
    const startAt = fromTaipeiInput(f.start);
    const endAt = fromTaipeiInput(f.end);
    const reward = Number(f.reward);
    const next: Record<string, string> = {};
    if (!f.code.trim()) next.code = "請輸入兌換碼";
    else if (f.code.trim().length > 50) next.code = "最多 50 字";
    if (!startAt) next.start = "請設定開始時間";
    if (!endAt) next.end = "請設定結束時間";
    if (startAt && endAt && endAt <= startAt) next.end = "結束要晚於開始";
    if (!Number.isInteger(reward) || reward < 1) next.reward = "請輸入 1 以上的整數";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = { code: f.code.trim(), startAt, endAt, reward };
    const ok = await run(
      () =>
        coupon
          ? adminSend("put", `/api/admin/coupons/${coupon.id}`, body)
          : adminSend("post", "/api/admin/coupons", body),
      "沒存成，請檢查欄位後再試。"
    );
    if (ok) onSaved();
  };

  const d = detail.data;
  const peak = d ? Math.max(1, ...d.dailyRedemptions.map(x => x.count)) : 1;

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={coupon ? coupon.code : "新增優惠券"}
      description="優惠券的兌換碼、期間、獎勵與領取紀錄"
      readOnly={readOnly}
      saving={saving}
      error={error}
      onSubmit={submit}
      onDelete={
        coupon && !locked
          ? () =>
              sendOrThrow(async () => {
                await adminSend("delete", `/api/admin/coupons/${coupon.id}`);
                onSaved();
              }, "刪除失敗，請稍後再試。")
          : undefined
      }
      deleteName={coupon?.code}
      deleteNote="兌換碼會立刻失效。"
    >
      <Field
        label="兌換碼"
        error={errors.code}
        hint={locked ? "已經有人領過，兌換碼不能改，也不能刪除" : undefined}
      >
        {(id, dsc) => (
          <input
            id={id}
            aria-describedby={dsc}
            aria-invalid={Boolean(errors.code) || undefined}
            maxLength={50}
            disabled={locked}
            value={f.code}
            onChange={e => set("code")(e.target.value)}
            className={cn(fieldCls, "font-mono")}
          />
        )}
      </Field>
      <div className="grid gap-4">
        <Field label="開始（台北時間）" error={errors.start}>
          {(id, dsc) => (
            <input
              id={id}
              aria-describedby={dsc}
              aria-invalid={Boolean(errors.start) || undefined}
              type="datetime-local"
              value={f.start}
              onChange={e => set("start")(e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
        <Field label="結束（台北時間）" error={errors.end}>
          {(id, dsc) => (
            <input
              id={id}
              aria-describedby={dsc}
              aria-invalid={Boolean(errors.end) || undefined}
              type="datetime-local"
              value={f.end}
              onChange={e => set("end")(e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
      </div>
      <Field label="女神石" error={errors.reward}>
        {(id, dsc) => (
          <input
            id={id}
            aria-describedby={dsc}
            aria-invalid={Boolean(errors.reward) || undefined}
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={f.reward}
            onChange={e => set("reward")(e.target.value)}
            className={cn(fieldCls, "tabular-nums")}
          />
        )}
      </Field>

      {coupon && (
        <section
          aria-label="領取紀錄"
          className="grid gap-3 border-t-2 border-dashed border-caramel-soft pt-4"
        >
          <p className="flex items-baseline justify-between">
            <span className="font-heading font-bold">領取紀錄</span>
            <span className="font-heading text-lg font-black tabular-nums">
              {coupon.redeemedCount}
              <span className="ml-0.5 text-xs font-normal text-muted-foreground">人</span>
            </span>
          </p>
          {detail.loading && <Skeleton className="h-24 rounded-xl" />}
          {detail.error && <LoadError message="領取紀錄載入失敗。" onRetry={detail.reload} />}
          {d && d.dailyRedemptions.length > 0 && (
            <figure>
              <div
                className="flex h-16 items-end gap-0.5"
                role="img"
                aria-label={`每日領取：${d.dailyRedemptions.map(x => `${x.date} ${x.count} 次`).join("、")}`}
              >
                {d.dailyRedemptions.slice(-30).map(x => (
                  <span
                    key={x.date}
                    title={`${x.date}：${x.count}`}
                    className="min-w-1 flex-1 rounded-t bg-caramel dark:bg-custard"
                    style={{ height: `${Math.max(6, (x.count / peak) * 100)}%` }}
                  />
                ))}
              </div>
              <figcaption className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>{d.dailyRedemptions.slice(-30)[0]?.date}</span>
                <span>{d.dailyRedemptions.at(-1)?.date}</span>
              </figcaption>
            </figure>
          )}
          {d && d.redemptions.length > 0 && (
            <ul className="grid max-h-56 gap-0.5 overflow-y-auto text-sm">
              {d.redemptions.map(r => (
                <li
                  key={`${r.user_id}-${r.created_at}`}
                  className="flex justify-between gap-3 rounded-lg px-2 py-1.5 odd:bg-muted/50"
                >
                  <span className="font-mono text-xs">{r.user_id.slice(0, 10)}…</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {shortDateTime(r.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {d && d.redemptions.length === 0 && (
            <p className="text-sm text-muted-foreground">還沒有人領。</p>
          )}
        </section>
      )}
    </EditorSheet>
  );
}
