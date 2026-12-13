import { useEffect, useMemo, useState } from "react";
import { ImageIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import useAdminAccess, { WRITE_LEVEL } from "./access";
import { adminSend, sendOrThrow, useAdminList, useSave } from "./api";
import type { GlobalOrder, OrderReply } from "./types";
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
} from "./ui";
import { fieldCls, oneLine } from "./shared";

// 全群指令：所有群組（有開「全群指令」功能的）共用的關鍵字回覆。
const MAX_REPLIES = 5;
const TOUCH: Record<string, string> = { "1": "全符合", "2": "關鍵字" };
const TYPE_LABEL: Record<string, string> = { text: "文字", image: "圖片" };

type Kind = "all" | "1" | "2";
type Editing = { mode: "new" } | { mode: "edit"; order: GlobalOrder } | null;

function replyPreview(r: OrderReply) {
  if (r.messageType === "text") return oneLine(r.reply, 80);
  return `［${TYPE_LABEL[r.messageType] ?? r.messageType}］`;
}

export default function AdminGlobalOrders() {
  const { canWrite } = useAdminAccess();
  const writable = canWrite("globalOrder");
  const orders = useAdminList<GlobalOrder>("/api/admin/global-orders");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [editing, setEditing] = useState<Editing>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.title = "全群指令 · 後台";
  }, []);

  const list = orders.list;
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (list ?? [])
      .filter(o => kind === "all" || String(o.touchType) === kind)
      .filter(
        o =>
          !k ||
          o.order.toLowerCase().includes(k) ||
          o.replyDatas.some(r => r.reply.toLowerCase().includes(k))
      )
      .sort((a, b) => a.order.localeCompare(b.order, "zh-Hant"));
  }, [list, q, kind]);
  const count = (k: string) => list?.filter(o => String(o.touchType) === k).length;

  const show = (e: Editing) => {
    setEditing(e);
    setOpen(true);
  };

  return (
    <div>
      <SectionBar title="全群指令" count={list?.length} readOnly={!writable}>
        <SearchBox value={q} onChange={setQ} label="搜尋指令或回覆" />
        {writable && (
          <Button onClick={() => show({ mode: "new" })}>
            <PlusIcon aria-hidden="true" />
            新增指令
          </Button>
        )}
      </SectionBar>
      <div className="mb-3">
        <FilterChips
          label="比對方式"
          value={kind}
          onChange={setKind}
          chips={[
            { key: "all", label: "全部", count: list?.length },
            { key: "1", label: TOUCH["1"], count: count("1") },
            { key: "2", label: TOUCH["2"], count: count("2") },
          ]}
        />
      </div>

      {orders.error ? (
        <LoadError message="指令列表載入失敗。" onRetry={orders.reload} />
      ) : !list ? (
        <LedgerSkeleton />
      ) : (
        <Ledger>
          {rows.length === 0 && (
            <LedgerEmpty>{list.length ? "沒有符合的指令" : "還沒有全群指令"}</LedgerEmpty>
          )}
          {rows.map(o => (
            <LedgerRow
              key={o.orderKey}
              label={`${writable ? "編輯" : "查看"}指令 ${o.order}`}
              active={open && editing?.mode === "edit" && editing.order.orderKey === o.orderKey}
              onClick={() => show({ mode: "edit", order: o })}
            >
              <div className="grid gap-1 md:grid-cols-[14rem_minmax(0,1fr)] md:items-center md:gap-4">
                <p className="flex min-w-0 items-center gap-2">
                  <Tag tone={String(o.touchType) === "1" ? "soon" : "off"}>
                    {TOUCH[String(o.touchType)] ?? o.touchType}
                  </Tag>
                  <span className="truncate font-bold">{o.order}</span>
                </p>
                <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                  {o.senderName && (
                    <Avatar
                      src={o.senderIcon}
                      name={o.senderName}
                      className="size-6 rounded-full text-xs"
                    />
                  )}
                  <span className="truncate">
                    {o.replyDatas[0] && replyPreview(o.replyDatas[0])}
                  </span>
                  {o.replyDatas.length > 1 && (
                    <span className="shrink-0 text-xs tabular-nums">
                      隨機 {o.replyDatas.length} 則
                    </span>
                  )}
                </p>
              </div>
            </LedgerRow>
          ))}
        </Ledger>
      )}

      {editing && (
        <OrderEditor
          key={editing.mode === "edit" ? editing.order.orderKey : "new"}
          open={open}
          order={editing.mode === "edit" ? editing.order : null}
          readOnly={!writable}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            await orders.refresh().catch(() => toast.error("已儲存，但列表沒更新，請重新整理"));
          }}
        />
      )}
    </div>
  );
}

function OrderEditor({
  open,
  order,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  order: GlobalOrder | null;
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [keyword, setKeyword] = useState(order?.order ?? "");
  const [touch, setTouch] = useState<"1" | "2">(String(order?.touchType) === "2" ? "2" : "1");
  const [replies, setReplies] = useState<OrderReply[]>(() =>
    order?.replyDatas.length
      ? order.replyDatas.map(r => ({ messageType: r.messageType || "text", reply: r.reply }))
      : [{ messageType: "text", reply: "" }]
  );
  const [senderName, setSenderName] = useState(order?.senderName ?? "");
  const [senderIcon, setSenderIcon] = useState(order?.senderIcon ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();

  const patch = (i: number, r: Partial<OrderReply>) =>
    setReplies(rs => rs.map((x, j) => (j === i ? { ...x, ...r } : x)));

  const submit = async () => {
    const filled = replies.filter(r => r.reply.trim());
    const next: Record<string, string> = {};
    if (!keyword.trim()) next.keyword = "請輸入觸發的文字";
    if (filled.length === 0) next.replies = "至少要有一則回覆";
    if (filled.some(r => r.messageType === "image" && !/^https:\/\//.test(r.reply.trim())))
      next.replies = "圖片網址要以 https:// 開頭";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const body = {
      ...(order ? { orderKey: order.orderKey } : {}),
      order: keyword.trim(),
      touchType: touch,
      senderName: senderName.trim(),
      senderIcon: senderIcon.trim(),
      replyDatas: filled.map(r => ({ messageType: r.messageType, reply: r.reply.trim() })),
    };
    const ok = await run(
      () => adminSend(order ? "put" : "post", "/api/admin/global-orders", body),
      "沒存成，請稍後再試。"
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={order ? (readOnly ? order.order : "編輯指令") : "新增指令"}
      description="全群指令的觸發文字與回覆"
      readOnly={readOnly}
      writeLevel={WRITE_LEVEL.globalOrder}
      saving={saving}
      error={error}
      onSubmit={submit}
      onDelete={
        order
          ? () =>
              sendOrThrow(async () => {
                await adminSend(
                  "delete",
                  `/api/admin/global-orders/${encodeURIComponent(order.orderKey)}`
                );
                onSaved();
              }, "刪除失敗，請稍後再試。")
          : undefined
      }
      deleteName={order?.order}
      deleteNote="所有群組會立刻停止回應這個指令。"
    >
      <Field label="觸發文字" error={errors.keyword}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.keyword) || undefined}
            value={keyword}
            onChange={e => {
              setKeyword(e.target.value);
              setErrors(x => ({ ...x, keyword: "" }));
            }}
            className={fieldCls}
          />
        )}
      </Field>
      <Segmented
        label="比對方式"
        value={touch}
        onChange={setTouch}
        options={[
          { key: "1", label: "整句相同" },
          { key: "2", label: "訊息含有" },
        ]}
      />

      <div className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold">回覆</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {replies.length}/{MAX_REPLIES}，隨機回一則
          </span>
        </div>
        {replies.map((r, i) => {
          const known = r.messageType === "text" || r.messageType === "image";
          return (
            <div key={i} className="grid gap-2 rounded-xl border-2 border-caramel-soft p-2.5">
              <div className="flex items-center gap-2">
                {known ? (
                  <div role="radiogroup" aria-label={`第 ${i + 1} 則的類型`} className="flex gap-1">
                    {(["text", "image"] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        role="radio"
                        aria-checked={r.messageType === t}
                        onClick={() => patch(i, { messageType: t, reply: "" })}
                        className={cn(
                          "min-h-9 rounded-full px-3 text-xs font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                          r.messageType === t
                            ? "bg-caramel text-custard dark:bg-custard dark:text-on-custard"
                            : "text-muted-foreground hover:bg-muted"
                        )}
                      >
                        {TYPE_LABEL[t]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <Tag tone="off">{r.messageType}</Tag>
                )}
                {replies.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="ml-auto"
                    aria-label={`刪除第 ${i + 1} 則回覆`}
                    onClick={() => setReplies(rs => rs.filter((_, j) => j !== i))}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                )}
              </div>
              {r.messageType === "image" ? (
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`第 ${i + 1} 則的圖片網址`}
                    inputMode="url"
                    placeholder="https://"
                    value={r.reply}
                    onChange={e => patch(i, { reply: e.target.value })}
                    className={fieldCls}
                  />
                  {/^https:\/\//.test(r.reply) ? (
                    <img
                      src={r.reply}
                      alt=""
                      className="size-11 shrink-0 rounded-lg border-2 border-caramel-soft object-cover"
                    />
                  ) : (
                    <ImageIcon
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                </div>
              ) : (
                <textarea
                  aria-label={`第 ${i + 1} 則的內容`}
                  value={r.reply}
                  rows={known ? 3 : 5}
                  onChange={e => patch(i, { reply: e.target.value })}
                  className={cn(fieldCls, "h-auto py-2", !known && "font-mono text-xs")}
                />
              )}
            </div>
          );
        })}
        {errors.replies && <p className="text-xs text-destructive">{errors.replies}</p>}
        {replies.length < MAX_REPLIES && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => setReplies(rs => [...rs, { messageType: "text", reply: "" }])}
          >
            <PlusIcon aria-hidden="true" />
            加一則回覆
          </Button>
        )}
      </div>

      <div className="grid gap-4">
        <Field label="發話名稱" hint="留空用布丁">
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              value={senderName}
              onChange={e => setSenderName(e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
        <Field label="發話頭像網址">
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              inputMode="url"
              placeholder="https://"
              value={senderIcon}
              onChange={e => setSenderIcon(e.target.value)}
              className={fieldCls}
            />
          )}
        </Field>
      </div>
    </EditorSheet>
  );
}
