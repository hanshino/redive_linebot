import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import useAdminAccess, { WRITE_LEVEL } from "../access";
import { adminSend, sendOrThrow, useAdminList, useSave } from "../api";
import { fromTaipeiInput, phaseOf, shortDateTime, toTaipeiInput } from "../time";
import type { Banner, BannerType, PoolCharacter } from "../types";
import {
  Avatar,
  EditorSheet,
  Field,
  Ledger,
  LedgerEmpty,
  LedgerRow,
  LedgerSkeleton,
  SectionBar,
  Segmented,
  Tag,
} from "../ui";
import { fieldCls } from "../shared";
import CharacterPicker from "./CharacterPicker";
import { inPrincessPool, pct, rateOf, starOf } from "./meta";

const BASE = "/admin/gacha-banner";
const TYPE_LABEL: Record<BannerType, string> = { rate_up: "機率提升", europe: "歐洲抽" };

function status(b: Banner) {
  if (!b.is_active) return { tone: "off", label: "未啟用" } as const;
  const p = phaseOf(b.start_at, b.end_at);
  if (p === "upcoming") return { tone: "soon", label: "排定" } as const;
  if (p === "ended") return { tone: "off", label: "已結束" } as const;
  return { tone: "live", label: "進行中" } as const;
}

export default function Banners({ pool }: { pool: PoolCharacter[] | null }) {
  const { id } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { canWrite } = useAdminAccess();
  const writable = canWrite("banner");
  const banners = useAdminList<Banner>("/api/admin/gacha-banners");
  const byId = useMemo(() => new Map((pool ?? []).map(c => [c.id, c])), [pool]);

  const list = banners.list;
  const isNew = pathname.endsWith("/new");
  const editing = id && list ? (list.find(b => String(b.id) === id) ?? null) : null;
  const missing = Boolean(id && list && !editing);

  return (
    <div>
      <SectionBar title="轉蛋活動" count={list?.length} readOnly={!writable}>
        {writable && (
          <Button className="ml-auto" onClick={() => navigate(`${BASE}/new`)}>
            <PlusIcon aria-hidden="true" />
            新增活動
          </Button>
        )}
      </SectionBar>

      {missing && (
        <p role="alert" className="mb-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm">
          找不到編號 {id} 的活動，可能已經刪除。
        </p>
      )}

      {banners.error ? (
        <LoadError message="活動列表載入失敗。" onRetry={banners.reload} />
      ) : !list || !pool ? (
        <LedgerSkeleton rows={3} />
      ) : (
        <Ledger>
          {list.length === 0 && <LedgerEmpty>還沒有轉蛋活動</LedgerEmpty>}
          {list.map(b => {
            const s = status(b);
            return (
              <LedgerRow
                key={b.id}
                label={`${writable ? "編輯" : "查看"} ${b.name}`}
                active={editing?.id === b.id}
                onClick={() => navigate(`${BASE}/${b.id}/edit`)}
              >
                <div className="grid gap-1.5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2">
                      <Tag tone={s.tone}>{s.label}</Tag>
                      <span className="truncate font-bold">{b.name}</span>
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {TYPE_LABEL[b.type] ?? b.type}
                        {b.type === "rate_up" && ` +${b.rate_boost}%`}
                        {b.type === "europe" && b.cost > 0 && ` ${b.cost} 石`}
                      </span>
                      <span>
                        {shortDateTime(b.start_at)} ～ {shortDateTime(b.end_at)}
                      </span>
                    </p>
                  </div>
                  {b.characterIds?.length > 0 && (
                    <div className="flex -space-x-2">
                      {b.characterIds.slice(0, 6).map(cid => {
                        const c = byId.get(cid);
                        return (
                          <Avatar
                            key={cid}
                            src={c?.imageUrl}
                            name={c?.name ?? "?"}
                            className="size-8 rounded-full ring-2 ring-card"
                          />
                        );
                      })}
                      {b.characterIds.length > 6 && (
                        <span className="grid size-8 place-items-center rounded-full bg-muted text-xs font-bold ring-2 ring-card">
                          +{b.characterIds.length - 6}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </LedgerRow>
            );
          })}
        </Ledger>
      )}

      {list && pool && (
        <BannerEditor
          key={isNew ? "new" : (editing?.id ?? "none")}
          open={isNew || Boolean(editing)}
          initial={editing}
          pool={pool}
          readOnly={!writable}
          onClose={() => navigate(BASE)}
          onSaved={async () => {
            navigate(BASE);
            await banners.refresh().catch(() => toast.error("已儲存，但列表沒更新，請重新整理"));
          }}
        />
      )}
    </div>
  );
}

function BannerEditor({
  open,
  initial,
  pool,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: Banner | null;
  pool: PoolCharacter[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState(() => ({
    name: initial?.name ?? "",
    type: (initial?.type ?? "rate_up") as BannerType,
    boost: String(initial?.rate_boost ?? 150),
    cost: initial?.cost ? String(initial.cost) : "",
    start: toTaipeiInput(initial?.start_at),
    end: toTaipeiInput(initial?.end_at),
    // 新活動預設不啟用：設定好、看過預覽再打開，避免一存檔就對玩家生效
    active: initial ? Boolean(initial.is_active) : false,
    ids: initial?.characterIds ?? [],
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF(prev => ({ ...prev, [k]: v }));
    setErrors(prev => ({ ...prev, [k]: "" }));
  };

  const ssr = useMemo(() => pool.filter(c => starOf(c) === 3), [pool]);
  const preview = useMemo(() => {
    if (f.type !== "rate_up") return [];
    const mult = (100 + (parseFloat(f.boost) || 0)) / 100;
    const picked = new Set(f.ids);
    // 每日抽只從公主池抽
    const daily = pool.filter(inPrincessPool);
    const total = daily.reduce((s, c) => s + rateOf(c) * (picked.has(c.id) ? mult : 1), 0);
    return f.ids.map(cid => {
      const c = pool.find(p => p.id === cid);
      const inDaily = c ? inPrincessPool(c) : false;
      const per = inDaily && total > 0 ? (rateOf(c!) * mult) / total : 0;
      return { id: cid, name: c?.name ?? `#${cid}`, inDaily, per, ten: 1 - (1 - per) ** 10 };
    });
  }, [f.type, f.boost, f.ids, pool]);

  const submit = async () => {
    const start = fromTaipeiInput(f.start);
    const end = fromTaipeiInput(f.end);
    const next: Record<string, string> = {};
    if (!f.name.trim()) next.name = "請輸入活動名稱";
    if (!start) next.start = "請設定開始時間";
    if (!end) next.end = "請設定結束時間";
    if (start && end && start >= end) next.end = "結束要晚於開始";
    const boost = Number(f.boost);
    if (f.type === "rate_up" && (f.boost.trim() === "" || !Number.isInteger(boost) || boost < 0))
      next.boost = "請輸入 0 以上的整數";
    const cost = Number(f.cost || 0);
    if (f.type === "europe" && (!Number.isInteger(cost) || cost < 0))
      next.cost = "請輸入 0 以上的整數，或留空";
    if (f.type === "rate_up" && f.ids.length === 0) next.ids = "至少選一位主打角色";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      name: f.name.trim(),
      type: f.type,
      rate_boost: f.type === "rate_up" ? boost : 0,
      // 留空代表用系統預設花費，送 0
      cost: f.type === "europe" ? cost : 0,
      start_at: start,
      end_at: end,
      is_active: f.active,
      characterIds: f.type === "rate_up" ? f.ids : [],
    };
    const ok = await run(
      () =>
        initial
          ? adminSend("put", `/api/admin/gacha-banners/${initial.id}`, body)
          : adminSend("post", "/api/admin/gacha-banners", body),
      "沒存成，請稍後再試。"
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={initial ? (readOnly ? initial.name : "編輯活動") : "新增活動"}
      description="轉蛋活動的期間、類型與主打角色"
      readOnly={readOnly}
      writeLevel={WRITE_LEVEL.banner}
      saving={saving}
      error={error}
      onSubmit={submit}
      onDelete={
        initial
          ? () =>
              sendOrThrow(async () => {
                await adminSend("delete", `/api/admin/gacha-banners/${initial.id}`);
                onSaved();
              }, "刪除失敗，請稍後再試。")
          : undefined
      }
      deleteName={initial?.name}
      deleteNote="活動與它的主打角色設定會一起刪除。"
    >
      <Field label="活動名稱" error={errors.name}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.name) || undefined}
            value={f.name}
            onChange={e => set("name", e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Segmented
        label="類型"
        value={f.type}
        onChange={v => set("type", v)}
        options={[
          { key: "rate_up", label: TYPE_LABEL.rate_up },
          { key: "europe", label: TYPE_LABEL.europe },
        ]}
      />
      <div className="grid gap-4">
        <Field label="開始（台北時間）" error={errors.start}>
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={Boolean(errors.start) || undefined}
              type="datetime-local"
              value={f.start}
              onChange={e => set("start", e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
        <Field label="結束（台北時間）" error={errors.end}>
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={Boolean(errors.end) || undefined}
              type="datetime-local"
              value={f.end}
              onChange={e => set("end", e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
      </div>
      {f.type === "rate_up" ? (
        <Field label="機率提升（%）" error={errors.boost}>
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={Boolean(errors.boost) || undefined}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={f.boost}
              onChange={e => set("boost", e.target.value)}
              className={cn(fieldCls, "tabular-nums")}
            />
          )}
        </Field>
      ) : (
        <Field label="每抽花費（女神石）" error={errors.cost} hint="留空用系統預設">
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={Boolean(errors.cost) || undefined}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={f.cost}
              onChange={e => set("cost", e.target.value)}
              className={cn(fieldCls, "tabular-nums")}
            />
          )}
        </Field>
      )}
      <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border-2 border-caramel-soft px-3">
        <span className="text-sm font-bold">啟用</span>
        <Switch checked={f.active} onCheckedChange={v => set("active", v)} />
      </label>
      {f.type === "rate_up" && (
        <>
          <CharacterPicker
            label="主打角色"
            multiple
            characters={ssr}
            selected={f.ids}
            error={errors.ids}
            onToggle={cid =>
              set("ids", f.ids.includes(cid) ? f.ids.filter(x => x !== cid) : [...f.ids, cid])
            }
          />
          {preview.length > 0 && (
            <div className="rounded-xl bg-muted/60 p-3">
              <p className="mb-1.5 text-sm font-bold">每日抽的機率</p>
              <ul className="grid gap-1 text-sm">
                {preview.map(p => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{p.name}</span>
                    {p.inDaily ? (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        每抽 {pct(p.per * 100)}，十連中 {pct(p.ten * 100)}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-destructive">不在每日池</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </EditorSheet>
  );
}
