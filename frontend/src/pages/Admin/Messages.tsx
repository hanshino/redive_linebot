import { useEffect, useMemo, useRef, useState } from "react";
import {
  DoorOpenIcon,
  PauseIcon,
  PlayIcon,
  UserMinusIcon,
  UserPlusIcon,
  UsersRoundIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import FilterChips from "@/components/FilterChips";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { connectNamespace, type LiveStatus } from "./live";
import { clockTime } from "./time";
import { Avatar } from "./ui";

// 訊息實況：Bot 收到的每個 LINE 事件（app/src/middleware/statistics.js 的 eventFire）
// 即時推到 socket.io 的 /admin/messages。只有開著頁面時收得到，沒有歷史。
const MAX = 200;

interface RawSource {
  type: "group" | "room" | "user";
  groupId?: string;
  roomId?: string;
  userId?: string;
  groupName?: string;
  groupUrl?: string;
  displayName?: string;
  pictureUrl?: string;
}
interface RawEvent {
  type: string;
  timestamp?: number;
  webhookEventId?: string;
  message?: { type: string; text?: string; address?: string };
  source: RawSource;
}
interface Item {
  key: string;
  at: number;
  type: string;
  sourceId: string;
  sourceType: RawSource["type"];
  place: string;
  placeIcon?: string;
  who: string;
  avatar?: string;
  text: string;
  /** 不是文字訊息：貼圖、加好友…… */
  muted: boolean;
}

const MESSAGE_LABEL: Record<string, string> = {
  image: "傳了圖片",
  video: "傳了影片",
  audio: "傳了語音",
  file: "傳了檔案",
  sticker: "傳了貼圖",
};
const EVENT_LABEL: Record<string, { text: string; icon: LucideIcon }> = {
  follow: { text: "加了好友", icon: UserPlusIcon },
  unfollow: { text: "封鎖了布丁", icon: UserMinusIcon },
  join: { text: "布丁被邀進群組", icon: UsersRoundIcon },
  leave: { text: "布丁被踢出群組", icon: DoorOpenIcon },
  memberJoined: { text: "有新成員加入", icon: UserPlusIcon },
  memberLeft: { text: "有成員離開", icon: UserMinusIcon },
};
const STATUS: Record<LiveStatus, { text: string; cls: string }> = {
  connecting: { text: "連線中…", cls: "text-muted-foreground" },
  connected: { text: "即時更新中", cls: "text-success" },
  reconnecting: { text: "連線中斷，重新連線中…", cls: "text-destructive" },
  denied: { text: "沒有權限，請重新登入", cls: "text-destructive" },
};
const SOURCE_LABEL = { group: "群組", room: "聊天室", user: "私訊" } as const;

let seq = 0;
function toItem(e: RawEvent): Item | null {
  const s = e?.source;
  if (!s) return null;
  const sourceId = s.groupId || s.roomId || s.userId || "?";
  const who = s.displayName || (s.type === "group" ? "成員" : "使用者");
  const place = s.type === "group" ? s.groupName || "群組" : s.type === "room" ? "聊天室" : who;
  let text: string;
  let muted = true;
  if (e.type === "message") {
    const m = e.message;
    if (m?.type === "text") {
      text = m.text ?? "";
      muted = false;
    } else if (m?.type === "location") text = `傳了位置：${m.address ?? ""}`;
    else text = MESSAGE_LABEL[m?.type ?? ""] ?? "傳了訊息";
  } else text = EVENT_LABEL[e.type]?.text ?? `事件：${e.type}`;
  return {
    key: e.webhookEventId || `l${seq++}`,
    at: e.timestamp || Date.now(),
    type: e.type,
    sourceId,
    sourceType: s.type,
    place,
    placeIcon: s.type === "group" ? s.groupUrl : s.pictureUrl,
    who,
    avatar: s.pictureUrl,
    text,
    muted,
  };
}

type Kind = "all" | RawSource["type"];

export default function AdminMessages() {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState<Item[]>([]);
  const [kind, setKind] = useState<Kind>("all");
  const [source, setSource] = useState<string | null>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    document.title = "訊息實況 · 後台";
    return connectNamespace(
      "/admin/messages",
      (name, data) => {
        if (name !== "newEvent") return;
        const it = toItem(data as RawEvent);
        if (!it) return;
        if (pausedRef.current) setHeld(h => [it, ...h].slice(0, MAX));
        else setItems(xs => [it, ...xs].slice(0, MAX));
      },
      setStatus
    );
  }, []);

  const togglePause = () => {
    const next = !paused;
    pausedRef.current = next;
    setPaused(next);
    if (!next) {
      setItems(xs => [...held, ...xs].slice(0, MAX));
      setHeld([]);
    }
  };

  const sources = useMemo(() => {
    const m = new Map<string, { item: Item; n: number }>();
    for (const it of items) {
      const cur = m.get(it.sourceId);
      if (cur) cur.n += 1;
      else m.set(it.sourceId, { item: it, n: 1 });
    }
    return [...m.values()];
  }, [items]);

  const shown = items.filter(
    it => (kind === "all" || it.sourceType === kind) && (!source || it.sourceId === source)
  );
  const count = (k: RawSource["type"]) => items.filter(i => i.sourceType === k).length;
  const picked = source ? sources.find(s => s.item.sourceId === source)?.item : null;
  const st = STATUS[status];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="font-heading text-xl font-black">訊息實況</h2>
          <p role="status" className={cn("text-sm", st.cls)}>
            {st.text}
          </p>
          {status !== "denied" && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              aria-pressed={paused}
              onClick={togglePause}
            >
              {paused ? <PlayIcon aria-hidden="true" /> : <PauseIcon aria-hidden="true" />}
              {paused ? (held.length ? `繼續（${held.length} 則新的）` : "繼續") : "暫停"}
            </Button>
          )}
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <FilterChips
            label="來源類型"
            value={kind}
            onChange={setKind}
            chips={[
              { key: "all", label: "全部", count: items.length },
              { key: "group", label: SOURCE_LABEL.group, count: count("group") },
              { key: "user", label: SOURCE_LABEL.user, count: count("user") },
              { key: "room", label: SOURCE_LABEL.room, count: count("room") },
            ]}
          />
          {picked && (
            <button
              type="button"
              onClick={() => setSource(null)}
              aria-label={`取消只看 ${picked.place}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 border-caramel bg-slot px-3 text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 xl:hidden"
            >
              只看 {picked.place}
              <XIcon className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="overflow-hidden rounded-[20px] border-2 border-caramel bg-card dark:border-custard/70">
          {shown.length === 0 ? (
            <p className="px-4 py-14 text-center text-sm text-muted-foreground">
              {status === "denied"
                ? "連不上：目前的登入沒有管理員身分。"
                : items.length
                  ? "這個篩選下沒有訊息"
                  : "等新的訊息進來…"}
            </p>
          ) : (
            <ol aria-label="最新的訊息在最上面" aria-live="off">
              {shown.map(it => {
                const Icon = EVENT_LABEL[it.type]?.icon;
                return (
                  <li
                    key={it.key}
                    className="flex gap-3 border-t border-dashed border-caramel-soft px-4 py-2.5 first:border-t-0"
                  >
                    {Icon ? (
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted">
                        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                      </span>
                    ) : (
                      <Avatar src={it.avatar} name={it.who} className="size-9 rounded-full" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-2 text-sm">
                        <span className="truncate font-bold">{it.who}</span>
                        {it.sourceType !== "user" && (
                          <button
                            type="button"
                            onClick={() => setSource(it.sourceId)}
                            className="max-w-[45%] truncate rounded text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                          >
                            {it.place}
                          </button>
                        )}
                        <time className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                          {clockTime(it.at)}
                        </time>
                      </p>
                      <p
                        className={cn(
                          "text-sm break-words whitespace-pre-wrap",
                          it.muted && "text-muted-foreground"
                        )}
                      >
                        {it.text}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <aside aria-label="來源" className="hidden xl:sticky xl:top-24 xl:block">
        <h3 className="mb-2 font-heading text-sm font-bold text-muted-foreground">
          來源 {sources.length}
        </h3>
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">還沒有</p>
        ) : (
          <ul className="grid max-h-[70dvh] gap-1 overflow-y-auto">
            {sources.map(({ item, n }) => {
              const on = source === item.sourceId;
              return (
                <li key={item.sourceId}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSource(on ? null : item.sourceId)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl border-2 p-2 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      on
                        ? "border-caramel bg-slot dark:border-custard"
                        : "border-transparent hover:bg-muted"
                    )}
                  >
                    <Avatar src={item.placeIcon} name={item.place} className="size-8 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{item.place}</span>
                      <span className="text-xs text-muted-foreground">
                        {SOURCE_LABEL[item.sourceType]}
                      </span>
                    </span>
                    <span className="font-heading font-bold tabular-nums">{n}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
