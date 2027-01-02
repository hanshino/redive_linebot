import { useEffect, useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { taipeiToday, weekdayOf } from "@/lib/date";
import { cn } from "@/lib/utils";
import useAdminAccess from "./access";
import { adminSend, sendOrThrow, useAdminList, useSave } from "./api";
import type { RaidEvent, WorldBoss } from "./types";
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

// 世界王：上面是活動，下面是大王圖鑑。活動開打前可以刪除，不能修改。
const MAX_FEATURED = 6;
/** 建立時要算每一天的最佳解 */
const CREATE_TIMEOUT_MS = 60_000;
const STATUS: Record<RaidEvent["status"], { tone: "soon" | "live" | "off"; label: string }> = {
  scheduled: { tone: "soon", label: "未開打" },
  active: { tone: "live", label: "進行中" },
  ended: { tone: "off", label: "已結束" },
};

const WB_ERRORS: Record<string, string> = {
  INVALID_BOSS_NAME: "名稱必填，最多 64 字。",
  INVALID_NAME: "主題必填，最多 64 字。",
  INVALID_START_DATE: "開打日不能是過去的日期。",
  INVALID_END_DATE: "結束日要是週日，整期 4 到 17 天。",
  INVALID_BOSS: "選到的大王已經不存在，請重新整理。",
  INVALID_FEATURED_UNITS: "本期新角色有問題，請重新挑選。",
  EVENT_OVERLAP: "這幾天跟另一期重疊了，請換日期。",
  EVENT_STARTED: "活動已經開打，不能刪除。",
  EVENT_NOT_FOUND: "找不到這個活動，可能已經刪除。",
  BOSS_IN_USE: "這隻世界王已經被用過，不能刪除。",
};

type Editing =
  { kind: "event"; event: RaidEvent | null } | { kind: "boss"; boss: WorldBoss | null } | null;

export default function AdminWorldboss() {
  const { canWrite } = useAdminAccess();
  const writable = canWrite("worldboss");
  const bosses = useAdminList<WorldBoss>("/api/admin/world-bosses");
  const events = useAdminList<RaidEvent>("/api/admin/raid-events");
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
    await Promise.all([bosses.refresh(), events.refresh()]).catch(() =>
      toast.error("已儲存，但列表沒更新，請重新整理")
    );
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
      <div>
        <SectionBar title="活動" count={events.list?.length} readOnly={!writable}>
          {writable && (
            <Button
              className="ml-auto"
              onClick={() => show({ kind: "event", event: null })}
              disabled={!bosses.list}
            >
              <PlusIcon aria-hidden="true" />
              新增活動
            </Button>
          )}
        </SectionBar>
        {events.error ? (
          <LoadError message="活動載入失敗。" onRetry={events.reload} />
        ) : !events.list ? (
          <LedgerSkeleton rows={3} />
        ) : (
          <Ledger>
            {events.list.length === 0 && <LedgerEmpty>還沒有活動</LedgerEmpty>}
            {events.list.map(event => (
              <LedgerRow
                key={event.id}
                label={`查看活動 ${event.name}`}
                active={open && editing?.kind === "event" && editing.event?.id === event.id}
                onClick={() => show({ kind: "event", event })}
              >
                <p className="flex items-center gap-2">
                  <Tag tone={STATUS[event.status].tone}>{STATUS[event.status].label}</Tag>
                  <span className="truncate font-bold">{event.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {event.startDate} ～ {event.endDate}，{event.bossName}
                </p>
              </LedgerRow>
            ))}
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
                </div>
              </LedgerRow>
            ))}
          </Ledger>
        )}
      </div>

      {editing?.kind === "event" && editing.event && (
        <EventSheet
          key={editing.event.id}
          open={open}
          event={editing.event}
          readOnly={!writable}
          onClose={() => setOpen(false)}
          onSaved={saved}
        />
      )}
      {editing?.kind === "event" && !editing.event && bosses.list && (
        <EventEditor
          open={open}
          bosses={bosses.list}
          readOnly={!writable}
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

function EventEditor({
  open,
  bosses,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  bosses: WorldBoss[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const cast = useAdminList<{ unitId: number; name: string }>("/api/admin/raid-cast");
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [boss, setBoss] = useState("");
  const [note, setNote] = useState("");
  const [featured, setFeatured] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();

  const submit = async () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "請輸入主題";
    if (!start || start < taipeiToday()) next.start = "要選今天或之後";
    if (!end || weekdayOf(end) !== 0 || end <= start) next.end = "要選開打日之後的週日";
    if (!boss) next.boss = "請選大王";
    setErrors(next);
    if (Object.keys(next).length) return;
    const ok = await run(
      () =>
        adminSend(
          "post",
          "/api/admin/raid-events",
          {
            name: name.trim(),
            announcement: note.trim() || null,
            start_date: start,
            end_date: end,
            boss_id: boss,
            featured_unit_ids: featured,
          },
          CREATE_TIMEOUT_MS
        ),
      "沒存成，請稍後再試。",
      WB_ERRORS
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title="新增活動"
      description="世界王活動的主題、開打日、大王與本期角色"
      readOnly={readOnly}
      saving={saving}
      error={error}
      onSubmit={submit}
      submitText="建立活動"
    >
      <Field label="主題" error={errors.name}>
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
      <Field label="開打日" error={errors.start} hint="選今天會馬上開打，之後不能刪除">
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.start) || undefined}
            type="date"
            value={start}
            onChange={e => setStart(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="結束日" error={errors.end} hint="週日結束，最後三天打大王">
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.end) || undefined}
            type="date"
            value={end}
            onChange={e => setEnd(e.target.value)}
            className={fieldCls}
          />
        )}
      </Field>
      <Field label="大王" error={errors.boss}>
        {(id, d) => (
          <select
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.boss) || undefined}
            value={boss}
            onChange={e => setBoss(e.target.value)}
            className={fieldCls}
          >
            <option value="">未選</option>
            {bosses.map(b => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </select>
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
      <Field
        label="本期新角色"
        hint={`可不選，最多 ${MAX_FEATURED} 隻，會優先排進每天的試用角色`}
        error={cast.error ? "角色名單載入失敗，可以先不選。" : undefined}
      >
        {(id, d) => (
          <select
            id={id}
            aria-describedby={d}
            value=""
            disabled={!cast.list || featured.length >= MAX_FEATURED}
            onChange={e => setFeatured(list => [...list, Number(e.target.value)])}
            className={fieldCls}
          >
            <option value="">加入角色</option>
            {cast.list
              ?.filter(c => !featured.includes(c.unitId))
              .map(c => (
                <option key={c.unitId} value={c.unitId}>
                  {c.name}
                </option>
              ))}
          </select>
        )}
      </Field>
      {featured.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {featured.map(unitId => {
            const label = cast.list?.find(c => c.unitId === unitId)?.name ?? unitId;
            return (
              <li key={unitId}>
                <Button
                  type="button"
                  variant="outline"
                  aria-label={`移除 ${label}`}
                  onClick={() => setFeatured(list => list.filter(x => x !== unitId))}
                >
                  {label}
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </EditorSheet>
  );
}

/** 建好的活動只能看；還沒開打可以整期刪除 */
function EventSheet({
  open,
  event,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  event: RaidEvent;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <InfoSheet
      open={open}
      onOpenChange={o => !o && onClose()}
      title={event.name}
      description="世界王活動的日期、大王與公告"
      className="grid justify-items-start gap-3"
    >
      <p className="tabular-nums">
        {event.startDate} ～ {event.endDate}
      </p>
      <p>大王：{event.bossName}</p>
      {event.announcement && <p className="whitespace-pre-line">{event.announcement}</p>}
      {event.status === "scheduled" && !readOnly && <CancelEvent event={event} onDone={onSaved} />}
    </InfoSheet>
  );
}

function CancelEvent({ event, onDone }: { event: RaidEvent; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const { saving, error, run } = useSave();
  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        刪除活動
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`刪除「${event.name}」？`}
        destructive
        description="排好的題目會一起刪除，要辦得重新建立。"
        confirmText="刪除活動"
        busy={saving}
        error={error}
        onConfirm={async () => {
          const ok = await run(
            () => adminSend("delete", `/api/admin/raid-events/${event.id}`),
            "刪除失敗，請稍後再試。",
            WB_ERRORS
          );
          if (ok) onDone();
        }}
      />
    </>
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
    const next: Record<string, string> = {};
    if (!f.name.trim()) next.name = "請輸入名稱";
    else if (f.name.trim().length > 64) next.name = "最多 64 字";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      name: f.name.trim(),
      // v3 的血量不看權重，欄位還在，照舊帶上
      hp_weight: Number(boss?.hp_weight ?? 1),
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
      description="世界王圖鑑的名稱、圖片與描述"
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
      deleteNote="被活動用過的世界王不能刪除。"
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
