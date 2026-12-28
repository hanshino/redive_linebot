import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InfoSheet from "@/components/InfoSheet";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  MAX_REPLIES,
  REPLY_TYPES,
  TOUCH,
  flex,
  parseJson,
  replyError,
  sticker,
  type Order,
  type Reply,
  type ReplyType,
} from "./orderData";
import { field, isPicture } from "./shared";

// 新增／編輯指令。改過內容再關掉要先確認，免得一個誤觸丟光。

interface Draft {
  order: string;
  touchType: "1" | "2";
  senderName: string;
  senderIcon: string;
  replies: (Reply & { id: number })[];
}

let seq = 0;
const blank = (messageType: ReplyType = "text") => ({ id: ++seq, messageType, reply: "" });

function initial(order: Order | null): Draft {
  return {
    order: order?.order ?? "",
    touchType: order?.touchType ?? "1",
    senderName: order?.senderName ?? "",
    senderIcon: order?.senderIcon ?? "",
    replies: order?.replies.length ? order.replies.map(r => ({ ...r, id: ++seq })) : [blank()],
  };
}

const snapshot = (d: Draft) =>
  JSON.stringify({ ...d, replies: d.replies.map(r => [r.messageType, r.reply]) });

export default function OrderEditor({
  open,
  order,
  url,
  onClose,
  onSaved,
}: {
  open: boolean;
  order: Order | null;
  url: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [draft, setDraft] = useState(() => initial(order));
  const [base] = useState(() => snapshot(initial(order)));
  const [senderOpen] = useState(() => !!(order?.senderName || order?.senderIcon));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discard, setDiscard] = useState(false);
  const ids = { order: useId(), name: useId(), icon: useId() };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft(d => ({ ...d, [k]: v }));
  const setReply = (id: number, patch: Partial<Reply>) =>
    setDraft(d => ({ ...d, replies: d.replies.map(r => (r.id === id ? { ...r, ...patch } : r)) }));
  const move = (i: number, dir: -1 | 1) =>
    setDraft(d => {
      const replies = [...d.replies];
      [replies[i], replies[i + dir]] = [replies[i + dir], replies[i]];
      return { ...d, replies };
    });

  const orderErr = draft.order.trim() ? null : "請填關鍵字";
  const nameErr = draft.senderName.length > 20 ? "名字最多 20 個字" : null;
  const iconErr =
    draft.senderIcon.trim() && !isPicture(draft.senderIcon) ? "要是 https 的 .jpg 或 .png" : null;
  const replyErrs = draft.replies.map(replyError);
  const valid = !orderErr && !nameErr && !iconErr && replyErrs.every(e => !e);
  const dirty = snapshot(draft) !== base;

  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscard(true);
    else onClose();
  };

  const save = async () => {
    setTried(true);
    setError(null);
    if (!valid) return;
    setSaving(true);
    const body = {
      ...(order ? { orderKey: order.orderKey } : {}),
      order: draft.order.trim(),
      touchType: draft.touchType,
      senderName: draft.senderName.trim(),
      senderIcon: draft.senderIcon.trim(),
      replyDatas: draft.replies.map(r => ({ messageType: r.messageType, reply: r.reply })),
    };
    try {
      const res = await (order ? api.put : api.post)(url, body, { skipForbiddenRedirect: true });
      // 這組端點失敗時也回 200，錯誤放在 body.status
      if ((res.data as { status?: string } | undefined)?.status === "fail") throw new Error("fail");
      toast.success(order ? "改好了" : `「${body.order}」加好了`);
      await onSaved();
    } catch {
      setError("沒存成，內容還在，請稍後再試");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <InfoSheet
        open={open}
        onOpenChange={o => !o && requestClose()}
        title={order ? "編輯指令" : "新增指令"}
        description="設定關鍵字與 Bot 的回覆"
        className="pb-0"
      >
        <div className="grid gap-5">
          <Field label="關鍵字" htmlFor={ids.order} error={tried ? orderErr : null}>
            <input
              id={ids.order}
              value={draft.order}
              maxLength={100}
              autoComplete="off"
              aria-invalid={tried && !!orderErr}
              onChange={e => set("order", e.target.value)}
              className={field}
            />
          </Field>

          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 font-heading text-sm font-bold">什麼時候回</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["1", "2"] as const).map(t => (
                <label
                  key={t}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border-2 px-3 text-center text-sm font-bold has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    draft.touchType === t
                      ? "border-caramel bg-slot"
                      : "border-caramel-soft text-muted-foreground"
                  )}
                >
                  <input
                    type="radio"
                    name="touch"
                    value={t}
                    checked={draft.touchType === t}
                    onChange={() => set("touchType", t)}
                    className="sr-only"
                  />
                  {t === "1" ? "整句一樣" : "句子裡有"}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {TOUCH[draft.touchType].long(draft.order.trim() || "關鍵字")}
            </p>
          </fieldset>

          <div className="grid gap-2">
            <p className="flex items-baseline justify-between font-heading text-sm font-bold">
              回覆
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {draft.replies.length} / {MAX_REPLIES}
              </span>
            </p>
            <ol className="grid gap-3">
              {draft.replies.map((r, i) => (
                <ReplyCard
                  key={r.id}
                  index={i}
                  total={draft.replies.length}
                  reply={r}
                  error={tried ? replyErrs[i] : null}
                  onChange={patch => setReply(r.id, patch)}
                  onMove={dir => move(i, dir)}
                  onRemove={() =>
                    setDraft(d => ({ ...d, replies: d.replies.filter(x => x.id !== r.id) }))
                  }
                />
              ))}
            </ol>
            {draft.replies.length < MAX_REPLIES && (
              <Button
                variant="outline"
                className="border-dashed"
                onClick={() => set("replies", [...draft.replies, blank()])}
              >
                <PlusIcon aria-hidden="true" />
                再加一則
              </Button>
            )}
          </div>

          <details className="group rounded-xl border-2 border-caramel-soft" open={senderOpen}>
            <summary className="flex min-h-11 cursor-pointer items-center px-3 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              回覆時換個名字、頭像
            </summary>
            <div className="grid gap-3 px-3 pb-3">
              <Field label="名字" htmlFor={ids.name} error={nameErr}>
                <input
                  id={ids.name}
                  value={draft.senderName}
                  onChange={e => set("senderName", e.target.value)}
                  placeholder="布丁"
                  aria-invalid={!!nameErr}
                  className={field}
                />
              </Field>
              <Field label="頭像網址" htmlFor={ids.icon} error={iconErr}>
                <input
                  id={ids.icon}
                  type="url"
                  inputMode="url"
                  value={draft.senderIcon}
                  onChange={e => set("senderIcon", e.target.value)}
                  placeholder="https://…/face.png"
                  aria-invalid={!!iconErr}
                  className={field}
                />
              </Field>
            </div>
          </details>

          <div className="sticky bottom-0 -mx-5 grid gap-2 border-t-2 border-caramel-soft bg-popover px-5 pt-3 pb-5">
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            {tried && !valid && !error && (
              <p role="alert" className="text-sm text-destructive">
                有欄位還沒填好
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" disabled={saving} onClick={requestClose}>
                取消
              </Button>
              <Button disabled={saving} onClick={save}>
                {saving ? "儲存中…" : "儲存"}
              </Button>
            </div>
          </div>
        </div>
      </InfoSheet>

      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title="不存了嗎？"
        description="剛才改的內容會丟掉。"
        confirmText="不存了"
        destructive
        onConfirm={() => {
          setDiscard(false);
          onClose();
        }}
      />
    </>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="font-heading text-sm font-bold">
        {label}
      </label>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function ReplyCard({
  index,
  total,
  reply,
  error,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  total: number;
  reply: Reply;
  error: string | null;
  onChange: (patch: Partial<Reply>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const id = useId();
  return (
    <li
      className={cn(
        "grid gap-2 rounded-xl border-2 p-3",
        error ? "border-destructive/60" : "border-caramel-soft"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label={`第 ${n} 則的種類`} className="flex flex-wrap gap-1">
          {REPLY_TYPES.map(t => (
            <button
              key={t.key}
              type="button"
              aria-pressed={reply.messageType === t.key}
              onClick={() =>
                reply.messageType !== t.key && onChange({ messageType: t.key, reply: "" })
              }
              className={cn(
                "min-h-9 rounded-full border-2 px-3 text-xs font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                reply.messageType === t.key
                  ? "border-caramel bg-caramel text-miyako dark:text-on-miyako"
                  : "border-caramel-soft text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0">
          <Button
            variant="ghost"
            size="icon"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`第 ${n} 則往上`}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`第 ${n} 則往下`}
          >
            <ArrowDownIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            disabled={total === 1}
            onClick={onRemove}
            aria-label={`刪掉第 ${n} 則`}
          >
            <Trash2Icon />
          </Button>
        </div>
      </div>
      <ReplyInput
        id={id}
        n={n}
        reply={reply}
        invalid={!!error}
        onChange={v => onChange({ reply: v })}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

function ReplyInput({
  id,
  n,
  reply,
  invalid,
  onChange,
}: {
  id: string;
  n: number;
  reply: Reply;
  invalid: boolean;
  onChange: (v: string) => void;
}) {
  if (reply.messageType === "image") {
    return (
      <input
        id={id}
        type="url"
        inputMode="url"
        aria-label={`第 ${n} 則的圖片網址`}
        aria-invalid={invalid}
        placeholder="https://…/picture.jpg"
        value={reply.reply}
        onChange={e => onChange(e.target.value)}
        className={field}
      />
    );
  }
  if (reply.messageType === "sticker") {
    const s = sticker(reply.reply);
    const push = (p: Partial<typeof s>) => onChange(JSON.stringify({ ...s, ...p }));
    return (
      <div className="grid grid-cols-2 gap-2">
        <input
          aria-label={`第 ${n} 則的 packageId`}
          aria-invalid={invalid}
          inputMode="numeric"
          placeholder="packageId"
          value={s.packageId}
          onChange={e => push({ packageId: e.target.value.trim() })}
          className={field}
        />
        <input
          aria-label={`第 ${n} 則的 stickerId`}
          aria-invalid={invalid}
          inputMode="numeric"
          placeholder="stickerId"
          value={s.stickerId}
          onChange={e => push({ stickerId: e.target.value.trim() })}
          className={field}
        />
      </div>
    );
  }
  if (reply.messageType === "flex")
    return <FlexInput n={n} raw={reply.reply} invalid={invalid} onChange={onChange} />;
  return (
    <textarea
      id={id}
      rows={3}
      aria-label={`第 ${n} 則的文字`}
      aria-invalid={invalid}
      value={reply.reply}
      onChange={e => onChange(e.target.value)}
      className={cn(field, "py-2")}
    />
  );
}

// Flex：替代文字＋contents JSON。JSON 打到一半不合法時先留著原文，合法了才寫回去。
function FlexInput({
  n,
  raw,
  invalid,
  onChange,
}: {
  n: number;
  raw: string;
  invalid: boolean;
  onChange: (v: string) => void;
}) {
  const [alt, setAlt] = useState(() => flex(raw).altText);
  const [body, setBody] = useState(() => flex(raw).contents);
  const push = (a: string, b: string) => {
    const contents = parseJson<unknown>(b);
    onChange(contents ? JSON.stringify({ altText: a, contents }) : JSON.stringify({ altText: a }));
  };
  return (
    <div className="grid gap-2">
      <input
        aria-label={`第 ${n} 則的替代文字`}
        aria-invalid={invalid}
        placeholder="替代文字（通知裡看到的那行）"
        value={alt}
        onChange={e => {
          setAlt(e.target.value);
          push(e.target.value, body);
        }}
        className={field}
      />
      <textarea
        rows={8}
        spellCheck={false}
        aria-label={`第 ${n} 則的 Flex contents JSON`}
        aria-invalid={invalid}
        placeholder={'{ "type": "bubble", "body": { … } }'}
        value={body}
        onChange={e => {
          setBody(e.target.value);
          push(alt, e.target.value);
        }}
        className={cn(field, "py-2 font-mono text-sm")}
      />
    </div>
  );
}
