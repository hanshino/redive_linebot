import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import FilterChips from "@/components/FilterChips";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import useAdminAccess, { WRITE_LEVEL } from "../access";
import { adminSend, sendOrThrow, useSave } from "../api";
import type { PoolCharacter } from "../types";
import {
  Avatar,
  EditorSheet,
  Field,
  Ledger,
  LedgerEmpty,
  LedgerRow,
  LedgerSkeleton,
  SearchBox,
  SectionBar,
  Segmented,
  Tag,
} from "../ui";
import { fieldCls } from "../shared";
import { STAR, pct, rateOf, starOf, inPrincessPool } from "./meta";

const BASE = "/admin/gacha-pool";
const COLS =
  "grid grid-cols-[2.5rem_minmax(0,1fr)_2.25rem_4rem] items-center gap-3 md:grid-cols-[2.5rem_minmax(0,1fr)_3.5rem_5.5rem]";

type StarKey = "all" | "3" | "2" | "1";

export default function Pool({
  pool,
  refresh,
}: {
  pool: PoolCharacter[] | null;
  refresh: () => Promise<unknown>;
}) {
  const { id } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { canWrite } = useAdminAccess();
  const writable = canWrite("pool");
  const [q, setQ] = useState("");
  const [star, setStar] = useState<StarKey>("all");

  const sums = useMemo(() => {
    const s: Record<number, { n: number; rate: number }> = {
      3: { n: 0, rate: 0 },
      2: { n: 0, rate: 0 },
      1: { n: 0, rate: 0 },
    };
    for (const c of pool ?? []) {
      const k = starOf(c);
      if (s[k]) {
        s[k].n += 1;
        s[k].rate += rateOf(c);
      }
    }
    return s;
  }, [pool]);

  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (pool ?? [])
      .filter(c => star === "all" || String(starOf(c)) === star)
      .filter(c => !k || c.name.toLowerCase().includes(k) || (c.tag ?? "").includes(k))
      .sort((a, b) => starOf(b) - starOf(a) || rateOf(a) - rateOf(b) || a.id - b.id);
  }, [pool, q, star]);

  const isNew = pathname.endsWith("/new");
  const editing = id && pool ? (pool.find(c => String(c.id) === id) ?? null) : null;
  const missing = Boolean(id && pool && !editing);

  return (
    <div>
      <SectionBar title="角色卡池" count={pool?.length} readOnly={!writable}>
        <SearchBox value={q} onChange={setQ} label="搜尋名字或標籤" />
        {writable && (
          <Button onClick={() => navigate(`${BASE}/new`)}>
            <PlusIcon aria-hidden="true" />
            新增角色
          </Button>
        )}
      </SectionBar>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <FilterChips
          label="星等"
          value={star}
          onChange={setStar}
          chips={[
            { key: "all", label: "全部", count: pool?.length },
            ...([3, 2, 1] as const).map(s => ({
              key: String(s) as StarKey,
              label: STAR[s].short,
              count: pct(sums[s].rate),
            })),
          ]}
        />
      </div>

      {missing && (
        <p role="alert" className="mb-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm">
          找不到編號 {id} 的角色，可能已經刪除。
        </p>
      )}

      {!pool ? (
        <LedgerSkeleton />
      ) : (
        <Ledger
          head={
            <div className={cn(COLS, "pr-7")}>
              <span />
              <span>角色</span>
              <span>星等</span>
              <span className="text-right">機率</span>
            </div>
          }
        >
          {rows.length === 0 && <LedgerEmpty>沒有符合的角色</LedgerEmpty>}
          {rows.map(c => {
            const s = STAR[starOf(c)];
            return (
              <LedgerRow
                key={c.id}
                label={`${writable ? "編輯" : "查看"} ${c.name}`}
                active={editing?.id === c.id}
                onClick={() => navigate(`${BASE}/${c.id}/edit`)}
              >
                <div className={COLS}>
                  <Avatar src={c.imageUrl} name={c.name} />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{c.name}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      {!inPrincessPool(c) && <Tag tone="off">不在每日池</Tag>}
                      {c.tag}
                    </p>
                  </div>
                  <span className={cn("font-heading text-sm font-black", s?.cls)}>{s?.short}</span>
                  <span className="text-right font-heading font-bold tabular-nums">
                    {pct(rateOf(c))}
                  </span>
                </div>
              </LedgerRow>
            );
          })}
        </Ledger>
      )}

      {pool && (
        <PoolEditor
          key={isNew ? "new" : (editing?.id ?? "none")}
          open={isNew || Boolean(editing)}
          initial={editing}
          pool={pool}
          readOnly={!writable}
          onClose={() => navigate(BASE)}
          onSaved={async () => {
            navigate(BASE);
            await refresh().catch(() => toast.error("已儲存，但列表沒更新，請重新整理"));
          }}
        />
      )}
    </div>
  );
}

function PoolEditor({
  open,
  initial,
  pool,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: PoolCharacter | null;
  pool: PoolCharacter[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState(() => ({
    name: initial?.name ?? "",
    imageUrl: initial?.imageUrl ?? "",
    star: String(initial ? starOf(initial) : 3) as "3" | "2" | "1",
    rate: initial ? String(rateOf(initial)) : "",
    princess: initial ? inPrincessPool(initial) : true,
    tag: initial?.tag ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();
  const set = (k: keyof typeof f) => (v: string | boolean) => {
    setF(prev => ({ ...prev, [k]: v }));
    setErrors(prev => ({ ...prev, [k]: "" }));
  };

  // 同星等其他角色的機率合計＋這一隻，存檔前先看到總和會變多少
  const others = pool
    .filter(c => starOf(c) === Number(f.star) && c.id !== initial?.id)
    .reduce((s, c) => s + rateOf(c), 0);
  const rate = parseFloat(f.rate);

  const submit = async () => {
    const url = f.imageUrl.trim().replace(/^['"]+|['"]+$/g, "");
    const next: Record<string, string> = {};
    if (!f.name.trim()) next.name = "請輸入角色名稱";
    if (f.rate === "" || Number.isNaN(rate)) next.rate = "請輸入機率";
    else if (rate < 0) next.rate = "機率不能小於 0";
    if (url && !url.startsWith("https://")) next.imageUrl = "網址要以 https:// 開頭";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const data = {
      name: f.name.trim(),
      headImage_url: url,
      star: Number(f.star),
      rate: f.rate,
      is_princess: f.princess ? 1 : 0,
      tag: f.tag.trim(),
    };
    const ok = await run(
      () =>
        initial
          ? adminSend("put", "/api/admin/gacha-pool", { id: initial.id, data })
          : adminSend("post", "/api/admin/gacha-pool", data),
      "沒存成，請稍後再試。"
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={initial ? (readOnly ? initial.name : "編輯角色") : "新增角色"}
      description="卡池角色的名字、頭像、星等與機率"
      readOnly={readOnly}
      writeLevel={WRITE_LEVEL.pool}
      saving={saving}
      error={error}
      onSubmit={submit}
      onDelete={
        initial
          ? () =>
              sendOrThrow(async () => {
                await adminSend("delete", `/api/admin/gacha-pool/${initial.id}`);
                onSaved();
              }, "刪除失敗，請稍後再試。")
          : undefined
      }
      deleteName={initial?.name}
      deleteNote="角色會從卡池移除，玩家之後抽不到。已經抽到的不受影響。"
    >
      <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3">
        <Avatar src={f.imageUrl.trim()} name={f.name || "?"} className="size-16 rounded-2xl" />
        <div className="min-w-0">
          <p className="truncate font-heading text-lg font-black">{f.name || "未命名"}</p>
          <p className={cn("font-heading text-sm font-black", STAR[Number(f.star)]?.cls)}>
            {STAR[Number(f.star)]?.short}
          </p>
        </div>
      </div>
      <Field label="名稱" error={errors.name}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.name) || undefined}
            value={f.name}
            onChange={e => set("name")(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="頭像網址" error={errors.imageUrl}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.imageUrl) || undefined}
            inputMode="url"
            value={f.imageUrl}
            onChange={e => set("imageUrl")(e.target.value)}
            placeholder="https://"
            className={fieldCls}
          />
        )}
      </Field>
      <Segmented
        label="星等"
        value={f.star}
        onChange={v => set("star")(v)}
        options={(["3", "2", "1"] as const).map(k => ({ key: k, label: STAR[Number(k)].short }))}
      />
      <Field
        label="機率（%）"
        error={errors.rate}
        hint={`${STAR[Number(f.star)]?.short} 合計 ${pct(others + (initial && starOf(initial) === Number(f.star) ? rateOf(initial) : 0))} → ${pct(others + (Number.isNaN(rate) ? 0 : rate))}`}
      >
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.rate) || undefined}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.001"
            value={f.rate}
            onChange={e => set("rate")(e.target.value)}
            className={cn(fieldCls, "tabular-nums")}
          />
        )}
      </Field>
      <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border-2 border-caramel-soft px-3">
        <span className="text-sm font-bold">放進每日抽的公主池</span>
        <Switch checked={f.princess} onCheckedChange={v => set("princess")(v)} />
      </label>
      <Field label="標籤">
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            value={f.tag}
            onChange={e => set("tag")(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
    </EditorSheet>
  );
}
