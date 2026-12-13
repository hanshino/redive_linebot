import { useEffect, useState } from "react";
import { PlayIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import useAdminAccess from "./access";
import { adminSend, failText, sendOrThrow, useAdminList, useSave } from "./api";
import { fromTaipeiInput, shortDateTime, toTaipeiInput } from "./time";
import type { SeasonStatus, WorldBoss, WorldBossSeason } from "./types";
import {
  Avatar,
  EditorSheet,
  Field,
  Ledger,
  LedgerEmpty,
  LedgerRow,
  LedgerSkeleton,
  SectionBar,
  Tag,
} from "./ui";
import { fieldCls } from "./shared";

// 世界王：上面是賽季（每季五王陣容），下面是圖鑑。只有草稿賽季能改、刪、開放。
const ROSTER = [1, 2, 3, 4, 5];
const STATUS: Record<SeasonStatus, { tone: "soon" | "live" | "off"; label: string }> = {
  draft: { tone: "soon", label: "草稿" },
  active: { tone: "live", label: "進行中" },
  settled: { tone: "off", label: "已結算" },
};

const WB_ERRORS: Record<string, string> = {
  INVALID_BOSS_NAME: "名稱必填，最多 64 字。",
  INVALID_HP_WEIGHT: "HP 權重要是大於 0 的數字。",
  INVALID_NAME: "賽季名稱必填，最多 64 字。",
  INVALID_END_TIME: "結束時間要在未來。",
  INVALID_ROSTER_SIZE: "五個位置都要選一隻世界王。",
  INVALID_ROSTER_BOSS_ID: "有位置選到無效的世界王，請重新挑選。",
  DUPLICATE_ROSTER_BOSS: "同一隻世界王不能出現在兩個位置。",
  ROSTER_BOSS_NOT_FOUND: "選到的世界王已經不存在，請重新整理。",
  BOSS_IN_USE: "這隻世界王已經被賽季用過，不能刪除。",
  SEASON_NOT_DRAFT: "這個賽季已經不是草稿，請重新整理。",
  ANOTHER_SEASON_ACTIVE: "已經有進行中的賽季，結算後才能開放下一季。",
  SEASON_NOT_FOUND: "找不到這個賽季，可能已經刪除。",
  INVALID_SEASON_ROSTER: "賽季的五王陣容不完整，無法開放。",
  NO_WORLD_BOSS: "圖鑑裡沒有世界王，無法開放。",
};

type Editing =
  | { kind: "season"; season: WorldBossSeason | null }
  | { kind: "boss"; boss: WorldBoss | null }
  | null;

export default function AdminWorldboss() {
  const { canWrite } = useAdminAccess();
  const writable = canWrite("worldboss");
  const bosses = useAdminList<WorldBoss>("/api/admin/world-bosses");
  const seasons = useAdminList<WorldBossSeason>("/api/admin/world-boss-seasons");
  const [editing, setEditing] = useState<Editing>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.title = "世界王 · 後台";
  }, []);

  const show = (e: Editing) => {
    setEditing(e);
    setOpen(true);
  };
  const saved = async () => {
    setOpen(false);
    await Promise.all([bosses.refresh(), seasons.refresh()]).catch(() =>
      toast.error("已儲存，但列表沒更新，請重新整理")
    );
  };
  const bossName = (id: number) => bosses.list?.find(b => Number(b.id) === Number(id))?.name;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
      <div>
        <SectionBar title="賽季" count={seasons.list?.length} readOnly={!writable}>
          {writable && (
            <Button
              className="ml-auto"
              onClick={() => show({ kind: "season", season: null })}
              disabled={!bosses.list}
            >
              <PlusIcon aria-hidden="true" />
              新增賽季
            </Button>
          )}
        </SectionBar>
        {seasons.error ? (
          <LoadError message="賽季載入失敗。" onRetry={seasons.reload} />
        ) : !seasons.list ? (
          <LedgerSkeleton rows={3} />
        ) : (
          <Ledger>
            {seasons.list.length === 0 && <LedgerEmpty>還沒有賽季</LedgerEmpty>}
            {seasons.list.map(s => {
              const st = STATUS[s.status] ?? { tone: "off", label: s.status };
              const roster = [...(s.roster ?? [])].sort((a, b) => a.position - b.position);
              return (
                <LedgerRow
                  key={s.id}
                  label={`${s.status === "draft" && writable ? "編輯" : "查看"}賽季 ${s.name}`}
                  active={open && editing?.kind === "season" && editing.season?.id === s.id}
                  onClick={() => show({ kind: "season", season: s })}
                >
                  <p className="flex items-center gap-2">
                    <Tag tone={st.tone}>{st.label}</Tag>
                    <span className="truncate font-bold">{s.name}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {s.start_time ? `${shortDateTime(s.start_time)} ～ ` : "結束 "}
                    {shortDateTime(s.end_time)}
                  </p>
                  <p
                    className={cn(
                      "mt-1 truncate text-sm",
                      roster.length === ROSTER.length ? "text-foreground/80" : "text-destructive"
                    )}
                  >
                    {roster.length
                      ? roster.map(r => r.name ?? bossName(r.world_boss_id) ?? "?").join("、")
                      : "還沒排五王陣容"}
                  </p>
                </LedgerRow>
              );
            })}
          </Ledger>
        )}
      </div>

      <div>
        <SectionBar title="世界王圖鑑" count={bosses.list?.length} readOnly={!writable}>
          {writable && (
            <Button
              variant="outline"
              className="ml-auto"
              onClick={() => show({ kind: "boss", boss: null })}
            >
              <PlusIcon aria-hidden="true" />
              新增世界王
            </Button>
          )}
        </SectionBar>
        {bosses.error ? (
          <LoadError message="世界王圖鑑載入失敗。" onRetry={bosses.reload} />
        ) : !bosses.list ? (
          <LedgerSkeleton rows={4} />
        ) : (
          <Ledger>
            {bosses.list.length === 0 && <LedgerEmpty>圖鑑還是空的</LedgerEmpty>}
            {bosses.list.map(b => (
              <LedgerRow
                key={b.id}
                label={`${writable ? "編輯" : "查看"} ${b.name}`}
                active={open && editing?.kind === "boss" && editing.boss?.id === b.id}
                onClick={() => show({ kind: "boss", boss: b })}
              >
                <div className="flex items-center gap-3">
                  <Avatar src={b.image} name={b.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{b.name}</p>
                    {b.description && (
                      <p className="truncate text-xs text-muted-foreground">{b.description}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                    HP ×
                    <span className="font-heading text-base font-bold text-foreground">
                      {Number(b.hp_weight)}
                    </span>
                  </span>
                </div>
              </LedgerRow>
            ))}
          </Ledger>
        )}
      </div>

      {editing?.kind === "season" && bosses.list && (
        <SeasonEditor
          key={editing.season?.id ?? "new"}
          open={open}
          season={editing.season}
          bosses={bosses.list}
          readOnly={!writable || Boolean(editing.season && editing.season.status !== "draft")}
          onClose={() => setOpen(false)}
          onSaved={saved}
        />
      )}
      {editing?.kind === "boss" && (
        <BossEditor
          key={editing.boss?.id ?? "new"}
          open={open}
          boss={editing.boss}
          readOnly={!writable}
          onClose={() => setOpen(false)}
          onSaved={saved}
        />
      )}
    </div>
  );
}

function SeasonEditor({
  open,
  season,
  bosses,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  season: WorldBossSeason | null;
  bosses: WorldBoss[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(season?.name ?? "");
  const [end, setEnd] = useState(toTaipeiInput(season?.end_time));
  const [note, setNote] = useState(season?.announcement ?? "");
  const [roster, setRoster] = useState<string[]>(() =>
    ROSTER.map(p => {
      const r = season?.roster?.find(x => Number(x.position) === p);
      return r ? String(r.world_boss_id) : "";
    })
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const { saving, error, run } = useSave();

  const dup = new Set(roster.filter((v, i) => v && roster.indexOf(v) !== i));

  const submit = async () => {
    const endIso = fromTaipeiInput(end);
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "請輸入賽季名稱";
    else if (name.trim().length > 64) next.name = "最多 64 字";
    if (!endIso) next.end = "請設定結束時間";
    else if (new Date(endIso).getTime() <= Date.now()) next.end = "結束時間要在未來";
    if (roster.some(v => !v) || dup.size) next.roster = "五個位置都要選，而且不能重複";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      name: name.trim(),
      announcement: note.trim() || null,
      end_time: endIso,
      boss_ids: roster.map(Number),
    };
    const ok = await run(
      () =>
        season
          ? adminSend("put", `/api/admin/world-boss-seasons/${season.id}`, body)
          : adminSend("post", "/api/admin/world-boss-seasons", body),
      "沒存成，請稍後再試。",
      WB_ERRORS
    );
    if (ok) onSaved();
  };

  const openNow = async () => {
    if (!season) return;
    setOpening(true);
    setOpenError(null);
    try {
      await adminSend("post", `/api/admin/world-boss-seasons/${season.id}/open`);
      setConfirmOpen(false);
      onSaved();
    } catch (err) {
      setOpenError(failText(err, "開放失敗，請稍後再試。", WB_ERRORS));
    } finally {
      setOpening(false);
    }
  };

  const draft = !season || season.status === "draft";

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={season ? season.name : "新增賽季"}
      description="世界王賽季的名稱、結束時間、公告與五王陣容"
      readOnly={readOnly}
      saving={saving}
      error={error}
      onSubmit={submit}
      submitText={season ? "儲存草稿" : "建立草稿"}
      onDelete={
        season && draft
          ? () =>
              sendOrThrow(
                async () => {
                  await adminSend("delete", `/api/admin/world-boss-seasons/${season.id}`);
                  onSaved();
                },
                "刪除失敗，請稍後再試。",
                WB_ERRORS
              )
          : undefined
      }
      deleteName={season?.name}
      deleteNote="草稿會被刪除，陣容設定一起消失。"
      footer={
        season &&
        draft && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOpenError(null);
              setConfirmOpen(true);
            }}
          >
            <PlayIcon aria-hidden="true" />
            立即開放
          </Button>
        )
      }
    >
      {season && !draft && (
        <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm">
          {STATUS[season.status]?.label}的賽季不能修改。
          {season.start_time && `開始於 ${shortDateTime(season.start_time)}。`}
        </p>
      )}
      <Field label="賽季名稱" error={errors.name}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.name) || undefined}
            maxLength={64}
            value={name}
            onChange={e => setName(e.target.value)}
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
            value={end}
            onChange={e => setEnd(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="公告">
        {(id, d) => (
          <textarea
            id={id}
            aria-describedby={d}
            rows={3}
            value={note}
            onChange={e => setNote(e.target.value)}
            className={cn(fieldCls, "h-auto py-2")}
          />
        )}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-bold">五王陣容</legend>
        {bosses.length < ROSTER.length && (
          <p className="text-xs text-destructive">
            圖鑑只有 {bosses.length} 隻，至少要 {ROSTER.length} 隻才排得滿。
          </p>
        )}
        {ROSTER.map((p, i) => {
          const v = roster[i];
          const bad = (errors.roster && !v) || dup.has(v);
          return (
            <label key={p} className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted font-heading font-black tabular-nums">
                {p}
              </span>
              <select
                value={v}
                aria-label={`${p} 號位`}
                aria-invalid={bad || undefined}
                onChange={e => {
                  const val = e.target.value;
                  setRoster(r => r.map((x, j) => (j === i ? val : x)));
                  setErrors(x => ({ ...x, roster: "" }));
                }}
                className={fieldCls}
              >
                <option value="">未選</option>
                {bosses.map(b => {
                  const id = String(b.id);
                  const taken = roster.some((x, j) => j !== i && x === id);
                  return (
                    <option key={id} value={id} disabled={taken}>
                      {b.name}
                      {taken ? "（已排）" : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          );
        })}
        {errors.roster && <p className="text-xs text-destructive">{errors.roster}</p>}
      </fieldset>
      {season && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`開放「${season.name}」？`}
          description="賽季會以伺服器時間立刻開始，所有玩家馬上就能出刀，開放後不能再改。"
          confirmText="立即開放"
          busy={opening}
          error={openError}
          onConfirm={openNow}
        />
      )}
    </EditorSheet>
  );
}

function BossEditor({
  open,
  boss,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  boss: WorldBoss | null;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState(() => ({
    name: boss?.name ?? "",
    hp: String(boss?.hp_weight ?? "1"),
    image: boss?.image ?? "",
    description: boss?.description ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();
  const set = (k: keyof typeof f) => (v: string) => {
    setF(prev => ({ ...prev, [k]: v }));
    setErrors(prev => ({ ...prev, [k]: "" }));
  };

  const submit = async () => {
    const hp = Number(f.hp);
    const next: Record<string, string> = {};
    if (!f.name.trim()) next.name = "請輸入名稱";
    else if (f.name.trim().length > 64) next.name = "最多 64 字";
    if (!Number.isFinite(hp) || hp <= 0) next.hp = "要是大於 0 的數字";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      name: f.name.trim(),
      hp_weight: hp,
      image: f.image.trim() || null,
      description: f.description.trim() || null,
    };
    const ok = await run(
      () =>
        boss
          ? adminSend("put", `/api/admin/world-bosses/${boss.id}`, body)
          : adminSend("post", "/api/admin/world-bosses", body),
      "沒存成，請稍後再試。",
      WB_ERRORS
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={boss ? (readOnly ? boss.name : "編輯世界王") : "新增世界王"}
      description="世界王圖鑑的名稱、HP 權重、圖片與描述"
      readOnly={readOnly}
      saving={saving}
      error={error}
      onSubmit={submit}
      onDelete={
        boss
          ? () =>
              sendOrThrow(
                async () => {
                  await adminSend("delete", `/api/admin/world-bosses/${boss.id}`);
                  onSaved();
                },
                "刪除失敗，請稍後再試。",
                WB_ERRORS
              )
          : undefined
      }
      deleteName={boss?.name}
      deleteNote="被賽季用過的世界王不能刪除。"
    >
      <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3">
        <Avatar src={f.image.trim()} name={f.name || "?"} className="size-16 rounded-2xl" />
        <p className="min-w-0 truncate font-heading text-lg font-black">{f.name || "未命名"}</p>
      </div>
      <Field label="名稱" error={errors.name}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.name) || undefined}
            maxLength={64}
            value={f.name}
            onChange={e => set("name")(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="HP 權重" error={errors.hp} hint="1 是標準血量，2 是兩倍">
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.hp) || undefined}
            type="number"
            inputMode="decimal"
            min="0.001"
            step="0.001"
            value={f.hp}
            onChange={e => set("hp")(e.target.value)}
            className={cn(fieldCls, "tabular-nums")}
          />
        )}
      </Field>
      <Field label="圖片網址">
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            inputMode="url"
            placeholder="https://"
            value={f.image}
            onChange={e => set("image")(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="描述">
        {(id, d) => (
          <textarea
            id={id}
            aria-describedby={d}
            rows={3}
            value={f.description}
            onChange={e => set("description")(e.target.value)}
            className={cn(fieldCls, "h-auto py-2")}
          />
        )}
      </Field>
    </EditorSheet>
  );
}
