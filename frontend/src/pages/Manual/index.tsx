import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import liff from "@line/liff";
import { toast } from "sonner";
import { CheckIcon, CopyIcon, ReplaceIcon, SearchIcon, SendIcon, XIcon } from "lucide-react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import { track } from "@/lib/analytics";
import api from "@/lib/api";
import { runLiffAction } from "@/lib/liffAuth";
import { cn } from "@/lib/utils";
import type { ManualInfo } from "@/types/api";
import {
  SECTIONS,
  actionText,
  matches,
  tokenize,
  type Command,
  type Section,
  type SectionKey,
} from "./commands";
import { stones } from "@/lib/format";

// 使用手冊：在 LINE 裡打的每個指令，照功能分類、可搜尋。
// 從聊天室打開時點一下就傳到聊天室；其他地方點一下是複製。

type Topic = "all" | "alias" | SectionKey;
const CHAT_TYPES = new Set(["group", "room", "utou"]);
const WHERE = { group: "限群組", user: "限私訊" } as const;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function Manual() {
  const { isAdmin, liffContext } = useLiff();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [topic, setTopic] = useState<Topic>((params.get("topic") as Topic) || "all");
  const [done, setDone] = useState<string | null>(null);
  const info = useApiData(() => api.get<ManualInfo>("/api/manual").then(r => r.data), true, []);
  const inChat = CHAT_TYPES.has(liffContext.type ?? "");

  useEffect(() => {
    document.title = "使用手冊";
  }, []);

  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 1500);
    return () => clearTimeout(id);
  }, [done]);

  const query = q.trim();
  const sections = useMemo(
    () =>
      SECTIONS.filter(s => !s.admin || isAdmin).map(s => ({
        ...s,
        hits: s.commands.filter(c => matches(c, s, query)),
      })),
    [isAdmin, query]
  );
  const aliases = info.data?.aliases ?? [];
  const aliasHits = aliases.filter(a =>
    `${a.alias} ${a.command} 別名`.toLowerCase().includes(query.toLowerCase())
  );

  const shown = sections.filter(s => (topic === "all" || topic === s.key) && s.hits.length > 0);
  const showAlias = (topic === "all" || topic === "alias") && aliasHits.length > 0;
  const total = shown.reduce((n, s) => n + s.hits.length, 0) + (showAlias ? aliasHits.length : 0);
  // 選了分類卻找不到時，告訴他其他分類有幾筆
  const allTotal = sections.reduce((n, s) => n + s.hits.length, 0) + aliasHits.length;

  const chips = [
    { key: "all" as Topic, label: "全部" },
    ...sections
      .filter(s => !query || s.hits.length > 0 || s.key === topic)
      .map(s => ({
        key: s.key as Topic,
        label: s.label,
        count: query ? s.hits.length : undefined,
      })),
    ...(aliases.length && (!query || aliasHits.length > 0 || topic === "alias")
      ? [{ key: "alias" as Topic, label: "別名", count: query ? aliasHits.length : undefined }]
      : []),
  ];

  async function act(say: string) {
    const { text, complete } = actionText(say);
    if (inChat && complete) {
      const r = await runLiffAction(() => liff.sendMessages([{ type: "text", text }]));
      if (r.ok) {
        track("manual_use", { command: say, how: "send" });
        setDone(say);
        toast(`已傳送「${text}」`);
        return;
      }
      if (r.reauth) return;
    }
    if (await copy(text)) {
      track("manual_use", { command: say, how: "copy" });
      setDone(say);
      toast(complete ? `已複製「${text}」` : `已複製「${text.trim()}」，貼上後補完後面`);
    } else {
      toast("沒辦法複製，長按指令自己選取");
    }
  }

  return (
    <div className="mx-auto max-w-2xl lg:max-w-5xl">
      <PageHeader title="使用手冊" art="manual" />
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div className="sticky top-0 z-30 md:top-16 -mx-4 grid grid-cols-[minmax(0,1fr)] gap-3 bg-background px-4 pt-4 pb-3 md:-mx-6 md:px-6 lg:top-24 lg:mx-0 lg:px-0 lg:pt-0">
          <div className="relative">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="搜尋指令，例如 猜拳"
              aria-label="搜尋指令"
              enterKeyHint="search"
              className="h-11 w-full rounded-full border-2 border-caramel bg-card pr-11 pl-11 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="清除搜尋"
                className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <XIcon className="size-5" />
              </button>
            )}
          </div>
          <div className="lg:hidden">
            <FilterChips label="指令分類" value={topic} onChange={setTopic} chips={chips} />
          </div>
          <div className="hidden lg:block">
            <FilterChips label="指令分類" value={topic} onChange={setTopic} chips={chips} wrap />
          </div>
        </div>

        <div className="grid gap-6 pt-2 lg:pt-0">
          <p className="sr-only" role="status">
            {query ? `找到 ${total} 個指令` : ""}
          </p>
          {shown.map(s => (
            <SectionBlock
              key={s.key}
              section={s}
              commands={s.hits}
              costs={info.data?.gacha}
              inChat={inChat}
              done={done}
              onAct={act}
            />
          ))}

          {showAlias && (
            <section aria-labelledby="sec-alias" className="grid gap-2">
              <SectionTitle id="sec-alias" icon={ReplaceIcon} label="別名" />
              <ul className="rounded-[20px] border-2 border-caramel bg-card">
                {aliasHits.map(a => (
                  <li
                    key={a.alias}
                    className="flex min-h-14 items-center gap-3 border-t border-dashed border-caramel-soft px-4 py-2 first:border-0"
                  >
                    <p className="min-w-0 flex-1 text-sm break-words">
                      <span className="font-heading text-base font-bold">{a.alias}</span>
                      <span className="text-muted-foreground"> 開頭會換成 </span>
                      <span className="font-heading font-bold">{a.command}</span>
                    </p>
                    <ActBtn
                      text={a.alias}
                      send={inChat}
                      done={done === a.alias}
                      onClick={() => act(a.alias)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(topic === "all" || topic === "alias") && !query && info.loading && (
            <Skeleton className="h-28 rounded-[20px]" />
          )}
          {(topic === "all" || topic === "alias") && info.error && (
            <LoadError message="別名讀不到，其他指令照常可用。" onRetry={info.reload} />
          )}

          {total === 0 && !(info.loading && topic === "alias") && (
            <div className="grid justify-items-center gap-3 rounded-[20px] border-2 border-dashed border-caramel-soft px-4 py-8 text-center">
              <p className="font-heading font-bold">
                {query
                  ? topic !== "all" && allTotal > 0
                    ? `這一類找不到「${query}」`
                    : `找不到「${query}」`
                  : "這一類沒有指令"}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  if (!(query && allTotal > 0)) setQ("");
                  setTopic("all");
                }}
              >
                {query && topic !== "all" && allTotal > 0 ? `看全部 ${allTotal} 筆` : "看全部指令"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionTitle({
  id,
  icon: Icon,
  label,
  stage,
}: {
  id: string;
  icon: Section["icon"];
  label: string;
  stage?: boolean;
}) {
  return (
    <h2 id={id} className="flex items-center gap-2 font-heading text-lg font-black">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-8 place-items-center rounded-full",
          stage ? "bg-stage text-custard" : "border-2 border-caramel text-currency"
        )}
      >
        <Icon className="size-4" />
      </span>
      {label}
    </h2>
  );
}

function SectionBlock({
  section,
  commands,
  costs,
  inChat,
  done,
  onAct,
}: {
  section: Section;
  commands: Command[];
  costs?: ManualInfo["gacha"];
  inChat: boolean;
  done: string | null;
  onAct: (say: string) => void;
}) {
  const id = `sec-${section.key}`;
  return (
    <section aria-labelledby={id} className="grid gap-2">
      <SectionTitle id={id} icon={section.icon} label={section.label} stage={section.stage} />
      <ul className="rounded-[20px] border-2 border-caramel bg-card">
        {commands.map(c => {
          const cost = c.cost && costs?.[c.cost];
          const { complete } = actionText(c.say);
          return (
            <li
              key={c.say}
              className="flex items-start gap-3 border-t border-dashed border-caramel-soft px-4 py-3 first:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Syntax say={c.say} />
                  {c.where && <Pill>{WHERE[c.where]}</Pill>}
                  {cost ? <Pill>{stones(cost)}</Pill> : null}
                </p>
                {c.alt && (
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    也可以打{" "}
                    {c.alt.map((a, i) => (
                      <span key={a}>
                        {i > 0 && "、"}
                        <Syntax say={a} small />
                      </span>
                    ))}
                  </p>
                )}
                <p className="mt-1 text-sm text-muted-foreground">{c.what}</p>
              </div>
              <ActBtn
                text={c.say}
                send={inChat && complete}
                done={done === c.say}
                onClick={() => onAct(c.say)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-muted px-2 text-xs leading-5 font-bold whitespace-nowrap text-muted-foreground tabular-nums">
      {children}
    </span>
  );
}

// 指令的樣子：要自己填的部分用虛線框（等你填），選填的再淡一點。
function Syntax({ say, small = false }: { say: string; small?: boolean }) {
  return (
    <code
      className={cn(
        "font-heading font-bold break-words text-foreground",
        small ? "text-sm" : "text-base"
      )}
    >
      {tokenize(say).map((t, i) =>
        t.kind === "plain" ? (
          <span key={i} className="whitespace-pre-wrap">
            {t.text}
          </span>
        ) : (
          <span
            key={i}
            className={cn(
              "mx-0.5 inline-block rounded-md border-2 border-dashed px-1 text-[0.9em] leading-snug",
              t.kind === "required"
                ? "border-caramel bg-slot"
                : "border-caramel-soft font-medium text-muted-foreground"
            )}
          >
            {t.text}
            {t.kind === "optional" && <span className="sr-only">（可省略）</span>}
          </span>
        )
      )}
    </code>
  );
}

function ActBtn({
  text,
  send,
  done,
  onClick,
}: {
  text: string;
  send: boolean;
  done: boolean;
  onClick: () => void;
}) {
  const Icon = done ? CheckIcon : send ? SendIcon : CopyIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${send ? "傳送" : "複製"}「${text}」`}
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full border-2 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:active:scale-100",
        done
          ? "border-cherry bg-cherry text-primary-foreground"
          : "border-caramel-soft text-muted-foreground hover:border-caramel hover:text-foreground"
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
