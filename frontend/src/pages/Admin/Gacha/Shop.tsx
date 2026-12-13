import { useMemo, useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import useAdminAccess, { WRITE_LEVEL } from "../access";
import { adminGet, adminSend, sendOrThrow, useAdminList, useSave } from "../api";
import type { CharacterImage, PoolCharacter, ShopItem } from "../types";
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
} from "../ui";
import { fieldCls } from "../shared";
import CharacterPicker from "./CharacterPicker";
import { STAR, starOf } from "./meta";

const COLS =
  "grid grid-cols-[2.5rem_minmax(0,1fr)_2.25rem_4.5rem] items-center gap-3 md:grid-cols-[2.5rem_minmax(0,1fr)_3.5rem_5.5rem]";
type Editing = { mode: "new" } | { mode: "edit"; item: ShopItem } | null;

export default function Shop({ pool }: { pool: PoolCharacter[] | null }) {
  const { canWrite } = useAdminAccess();
  const writable = canWrite("shop");
  const items = useAdminList<ShopItem>("/api/god-stone-shop");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [open, setOpen] = useState(false);

  const list = items.list;
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (list ?? [])
      .filter(i => !k || i.name.toLowerCase().includes(k))
      .sort((a, b) => starOf(b) - starOf(a) || a.price - b.price);
  }, [list, q]);

  const show = (e: Editing) => {
    setEditing(e);
    setOpen(true);
  };

  return (
    <div>
      <SectionBar title="女神石商店" count={list?.length} readOnly={!writable}>
        <SearchBox value={q} onChange={setQ} label="搜尋商品" />
        {writable && (
          <Button onClick={() => show({ mode: "new" })} disabled={!pool}>
            <PlusIcon aria-hidden="true" />
            上架角色
          </Button>
        )}
      </SectionBar>

      {items.error ? (
        <LoadError message="商店資料載入失敗。" onRetry={items.reload} />
      ) : !list ? (
        <LedgerSkeleton />
      ) : (
        <Ledger
          head={
            <div className={cn(COLS, "pr-7")}>
              <span />
              <span>商品</span>
              <span>星等</span>
              <span className="text-right">價格</span>
            </div>
          }
        >
          {rows.length === 0 && (
            <LedgerEmpty>{list.length ? "沒有符合的商品" : "商店還沒有商品"}</LedgerEmpty>
          )}
          {rows.map(i => {
            const s = STAR[starOf(i)];
            return (
              <LedgerRow
                key={i.id}
                label={`${writable ? "編輯" : "查看"} ${i.name}`}
                active={open && editing?.mode === "edit" && editing.item.id === i.id}
                onClick={() => show({ mode: "edit", item: i })}
              >
                <div className={COLS}>
                  <Avatar src={i.headImage} name={i.name} />
                  <p className="truncate font-bold">{i.name}</p>
                  <span className={cn("font-heading text-sm font-black", s?.cls)}>{s?.short}</span>
                  <span className="text-right font-heading font-bold tabular-nums">
                    {i.price.toLocaleString()}
                    <span className="ml-0.5 text-xs font-normal text-muted-foreground">石</span>
                  </span>
                </div>
              </LedgerRow>
            );
          })}
        </Ledger>
      )}

      {list && pool && editing && (
        <ShopEditor
          key={editing.mode === "edit" ? editing.item.id : "new"}
          open={open}
          item={editing.mode === "edit" ? editing.item : null}
          pool={pool}
          listed={list}
          readOnly={!writable}
          onClose={() => setOpen(false)}
          onSaved={async () => {
            setOpen(false);
            await items.refresh().catch(() => toast.error("已儲存，但列表沒更新，請重新整理"));
          }}
        />
      )}
    </div>
  );
}

function ShopEditor({
  open,
  item,
  pool,
  listed,
  readOnly,
  onClose,
  onSaved,
}: {
  open: boolean;
  item: ShopItem | null;
  pool: PoolCharacter[];
  listed: ShopItem[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  // 上架時才需要大圖對照表
  const images = useApiData(
    () => adminGet<CharacterImage[]>("/api/characters/images"),
    !item && !readOnly,
    []
  );
  const [pick, setPick] = useState<number | null>(null);
  const [price, setPrice] = useState(item ? String(item.price) : "500");
  const [image, setImage] = useState(item?.itemImage ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { saving, error, run } = useSave();

  const available = useMemo(() => {
    const taken = new Set(listed.map(i => Number(i.itemId)));
    return pool.filter(c => !taken.has(Number(c.id)));
  }, [pool, listed]);

  const choose = (cid: number) => {
    setPick(cid);
    setErrors(e => ({ ...e, pick: "" }));
    const c = pool.find(p => p.id === cid);
    const full = images.data?.find(i => i.unitName === c?.name)?.fullImage;
    if (full) setImage(full);
  };

  const submit = async () => {
    const n = Number(price);
    const next: Record<string, string> = {};
    if (!item && pick === null) next.pick = "請選擇要上架的角色";
    if (price.trim() === "" || !Number.isInteger(n) || n < 1) next.price = "請輸入 1 以上的整數";
    if (!image.trim()) next.image = "請填大圖網址";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const ok = await run(
      () =>
        item
          ? adminSend("put", `/api/admin/god-stone-shop/items/${item.id}`, {
              id: item.id,
              price: n,
              item_image: image.trim(),
            })
          : adminSend("post", "/api/admin/god-stone-shop/items", {
              id: pick,
              price: n,
              item_image: image.trim(),
            }),
      "沒存成，請稍後再試。"
    );
    if (ok) onSaved();
  };

  return (
    <EditorSheet
      open={open}
      onClose={onClose}
      title={item ? item.name : "上架角色"}
      description="女神石商店的商品與價格"
      readOnly={readOnly}
      writeLevel={WRITE_LEVEL.shop}
      saving={saving}
      error={error}
      onSubmit={submit}
      submitText={item ? "儲存" : "上架"}
      onDelete={
        item
          ? () =>
              sendOrThrow(async () => {
                await adminSend("delete", `/api/admin/god-stone-shop/items/${item.id}`);
                onSaved();
              }, "下架失敗，請稍後再試。")
          : undefined
      }
      deleteName={item?.name}
      deleteNote="商品會從女神石商店下架。已經換到的玩家不受影響。"
    >
      {!item &&
        (images.error ? (
          <LoadError message="角色大圖載入失敗，可以手動填網址。" onRetry={images.reload} />
        ) : available.length === 0 ? (
          <p className="rounded-xl bg-muted/60 px-3 py-2 text-sm">卡池的角色都上架了。</p>
        ) : (
          <CharacterPicker
            label="角色"
            characters={available}
            selected={pick === null ? [] : [pick]}
            onToggle={choose}
            error={errors.pick}
          />
        ))}
      <Field label="價格（女神石）" error={errors.price}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.price) || undefined}
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={price}
            onChange={e => {
              setPrice(e.target.value);
              setErrors(x => ({ ...x, price: "" }));
            }}
            className={cn(fieldCls, "tabular-nums")}
          />
        )}
      </Field>
      <Field label="大圖網址" error={errors.image}>
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={Boolean(errors.image) || undefined}
            inputMode="url"
            value={image}
            onChange={e => {
              setImage(e.target.value);
              setErrors(x => ({ ...x, image: "" }));
            }}
            placeholder="https://"
            className={fieldCls}
          />
        )}
      </Field>
      {image.trim() && (
        <img
          src={image.trim()}
          alt="商品大圖預覽"
          className="aspect-video w-full rounded-2xl border-2 border-caramel-soft bg-muted object-cover"
        />
      )}
    </EditorSheet>
  );
}
