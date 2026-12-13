import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronRightIcon, PlusIcon, SearchIcon } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { Face } from "@/pages/Rankings/Podium";
import type { CustomOrderRow } from "@/types/api";
import OrderEditor from "./OrderEditor";
import { TOUCH, flex, groupOrders, replySummary, sticker, stickerUrl, type Order } from "./orders";
import { ago, field, frame, get } from "./shared";

// 自訂指令：一列一個關鍵字。點開看 Bot 會回什麼；能管理的人在抽屜裡編輯、刪除。
// sourceId 是群組（C…）或自己的 1 對 1 聊天（U…）。

const byName = (a: Order, b: Order) => a.order.localeCompare(b.order, "zh-Hant");

export default function Orders({ sourceId, canEdit }: { sourceId: string; canEdit: boolean }) {
  const url = `/api/sources/${sourceId}/custom-orders`;
  const fetched = useApiData(() => get<CustomOrderRow[]>(url), true, [url]);
  // 存檔後重抓一次蓋在上面，不讓清單閃回骨架
  const [local, setLocal] = useState<CustomOrderRow[] | null>(null);
  const rows = local ?? fetched.data;
  const refresh = () =>
    get<CustomOrderRow[]>(url)
      .then(setLocal)
      .catch(() => toast.error("清單沒更新到，重新整理看看"));

  const [q, setQ] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<Order | "new" | null>(null);
  const [removing, setRemoving] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const orders = useMemo(() => groupOrders(Array.isArray(rows) ? rows : []), [rows]);
  const active = orders.filter(o => o.status === 1).sort(byName);
  const removed = orders.filter(o => o.status !== 1).sort(byName);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? active.filter(
        o =>
          o.order.toLowerCase().includes(needle) ||
          o.replies.some(r => replySummary(r).toLowerCase().includes(needle))
      )
    : active;
  const open = orders.find(o => o.orderKey === openKey) ?? null;

  const setStatus = async (o: Order, status: 0 | 1) => {
    await api.put(`${url}/${o.orderKey}/status`, { status }, { skipForbiddenRedirect: true });
    await refresh();
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    setErr(null);
    try {
      await setStatus(removing, 0);
      toast.success(`「${removing.order}」刪掉了`);
      setRemoving(null);
      setOpenKey(null);
    } catch {
      setErr("沒刪成，請稍後再試");
    } finally {
      setBusy(false);
    }
  };

  const restore = (o: Order) =>
    setStatus(o, 1)
      .then(() => toast.success(`「${o.order}」回來了`))
      .catch(() => toast.error("沒復原成，請稍後再試"));

  if (!rows && fetched.loading) return <Skeleton className="h-80 rounded-[1.25rem]" />;
  if (!rows) return <LoadError message="指令清單載入失敗。" onRetry={fetched.reload} />;

  return (
    <section
      aria-labelledby="orders-h"
      className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="orders-h" className="font-heading text-lg font-black">
          自訂指令{" "}
          <span className="text-sm text-muted-foreground tabular-nums">{active.length}</span>
        </h2>
        {canEdit && (
          <Button onClick={() => setEditing("new")}>
            <PlusIcon aria-hidden="true" />
            新增指令
          </Button>
        )}
      </div>

      {active.length > 8 && (
        <label className="relative block">
          <span className="sr-only">找指令</span>
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="找關鍵字或回覆"
            className={cn(field, "pl-9")}
          />
        </label>
      )}

      {active.length === 0 ? (
        <div className="grid justify-items-center gap-1 rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-8 text-center">
          <p className="font-heading font-bold">還沒有自訂指令</p>
          <p className="text-sm text-muted-foreground">
            {canEdit
              ? "按「新增指令」，或在聊天室輸入 #新增指令 關鍵字 回覆"
              : "在聊天室輸入 #新增指令 關鍵字 回覆"}
          </p>
        </div>
      ) : shown.length === 0 ? (
        <p className="p-6 text-center text-muted-foreground">沒有符合「{q}」的指令</p>
      ) : (
        <ul className={cn(frame, "overflow-hidden")}>
          {shown.map(o => (
            <li
              key={o.orderKey}
              className="border-t border-dashed border-caramel-soft first:border-0"
            >
              <button
                type="button"
                onClick={() => setOpenKey(o.orderKey)}
                className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <b className="truncate font-heading">{o.order}</b>
                    <span className="shrink-0 rounded-full border border-caramel-soft px-2 text-xs text-muted-foreground">
                      {TOUCH[o.touchType].short}
                    </span>
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {replySummary(o.replies[0] ?? { messageType: "text", reply: "" })}
                    {o.replies.length > 1 && `（共 ${o.replies.length} 則）`}
                  </span>
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {o.lastTouch ? ago(o.lastTouch) : "還沒用過"}
                  <ChevronRightIcon aria-hidden="true" className="size-4" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {canEdit && removed.length > 0 && (
        <details className="group rounded-[1.25rem] border-2 border-caramel-soft">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between rounded-[1.25rem] px-4 font-heading text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            已刪除 {removed.length} 個
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
          </summary>
          <ul className="px-4 pb-2">
            {removed.map(o => (
              <li
                key={o.orderKey}
                className="flex min-h-12 items-center justify-between gap-3 border-t border-dashed border-caramel-soft"
              >
                <span className="min-w-0 truncate text-muted-foreground">{o.order}</span>
                <Button size="sm" variant="outline" onClick={() => restore(o)}>
                  復原
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <InfoSheet
        open={!!open}
        onOpenChange={o => !o && setOpenKey(null)}
        title={open?.order ?? ""}
        description="這個指令會回覆的內容"
      >
        {open && (
          <div className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {TOUCH[open.touchType].long(open.order)}
            </p>
            <Preview order={open} />
            {canEdit && open.status === 1 && (
              <div className="grid grid-cols-2 gap-2 border-t-2 border-dashed border-caramel-soft pt-4">
                <Button variant="outline" onClick={() => setEditing(open)}>
                  編輯
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setErr(null);
                    setRemoving(open);
                  }}
                >
                  刪除
                </Button>
              </div>
            )}
          </div>
        )}
      </InfoSheet>

      {canEdit && (
        <OrderEditor
          key={editing === "new" ? "new" : (editing?.orderKey ?? "closed")}
          open={editing !== null}
          order={editing === "new" ? null : editing}
          url={url}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={o => !o && setRemoving(null)}
        title={`刪除「${removing?.order ?? ""}」？`}
        description="Bot 馬上就不會再回這個指令。之後可以從「已刪除」復原。"
        confirmText="刪除"
        destructive
        busy={busy}
        error={err}
        onConfirm={confirmRemove}
      />
    </section>
  );
}

// Bot 會怎麼回：照聊天室的樣子排出每一則
function Preview({ order }: { order: Order }) {
  const name = order.senderName || "布丁";
  return (
    <div className="flex gap-2 rounded-2xl bg-muted/60 p-3">
      <Face
        src={order.senderIcon || null}
        name={name}
        className="size-9 bg-custard text-sm text-on-custard"
      />
      <div className="grid min-w-0 flex-1 justify-items-start gap-1.5">
        <p className="text-xs text-muted-foreground">{name}</p>
        {order.replies.map((r, i) => (
          <Bubble key={i} type={r.messageType} raw={r.reply} />
        ))}
      </div>
    </div>
  );
}

function Bubble({ type, raw }: { type: string; raw: string }) {
  if (type === "image") {
    return (
      <img
        src={raw}
        alt="回覆的圖片"
        loading="lazy"
        referrerPolicy="no-referrer"
        className="max-h-48 w-fit max-w-full rounded-2xl border-2 border-caramel-soft object-contain"
      />
    );
  }
  if (type === "sticker") {
    const s = sticker(raw);
    return <img src={stickerUrl(s.stickerId)} alt="貼圖" loading="lazy" className="size-24" />;
  }
  const text = type === "flex" ? `Flex 訊息：${flex(raw).altText}` : raw;
  return (
    <p
      className={cn(
        "w-fit max-w-full rounded-2xl rounded-tl-sm bg-card px-3 py-2 text-sm whitespace-pre-wrap break-words",
        type === "flex" && "border-2 border-dashed border-caramel-soft text-muted-foreground"
      )}
    >
      {text}
    </p>
  );
}
