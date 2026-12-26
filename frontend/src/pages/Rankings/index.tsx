import type { ArtName } from "@/art";
import ArtSlot from "@/components/ArtSlot";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useLiff from "@/context/useLiff";
import useTrackTab from "@/hooks/useTrackTab";
import useApiData, { type ApiData } from "@/hooks/useApiData";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type {
  CountRankRow,
  GodStoneRankRow,
  LevelRankRow,
  MyRanks,
  SupportMe,
  SupportRankRow,
} from "@/types/api";
import {
  BOARDS,
  boardOf,
  countRows,
  levelRows,
  mineOf,
  stoneRows,
  supportRows,
  type BoardKey,
  type Mine,
  type Row,
} from "./boards";
import { Face, Podium, RankList } from "./Podium";

// 排行榜：跨遊戲的累積榜（等級、收集、女神石、成就、支持）。
// 猜拳、世界王、賽馬的排名留在各自的遊戲頁，這裡只放入口。

const get = <T,>(url: string) => api.get<T>(url).then(r => r.data);
const fetchSupport = () =>
  get<{ items: SupportRankRow[]; total: number }>("/api/support-rankings").then(d =>
    supportRows(d.items ?? [])
  );

const GAME_LINKS: { label: string; path: string; art: ArtName }[] = [
  { label: "猜拳", path: "/janken", art: "janken" },
  { label: "世界王", path: "/worldboss", art: "worldboss" },
  { label: "蘭德索爾盃", path: "/race", art: "race" },
];

export default function Rankings() {
  const { loggedIn, profile, login } = useLiff();
  const [params, setParams] = useSearchParams();
  const tab = boardOf(params.get("tab"));
  useTrackTab(tab);

  const boards: Record<BoardKey, ApiData<Row[]>> = {
    level: useApiData(
      () => get<LevelRankRow[]>("/api/chat-levels/rankings").then(levelRows),
      true,
      []
    ),
    gacha: useApiData(
      () => get<CountRankRow[]>("/api/gacha/rankings/0").then(d => countRows(d, "隻")),
      true,
      []
    ),
    godStone: useApiData(
      () => get<GodStoneRankRow[]>("/api/god-stone/rankings").then(stoneRows),
      true,
      []
    ),
    achievement: useApiData(
      () => get<CountRankRow[]>("/api/achievements/rankings").then(d => countRows(d, "個")),
      true,
      []
    ),
    support: useApiData(fetchSupport, true, []),
  };
  const me = useApiData(() => get<MyRanks>("/api/rankings/me"), loggedIn, [loggedIn]);
  const supportMe = useApiData(() => get<SupportMe>("/api/support-rankings/me"), loggedIn, [
    loggedIn,
  ]);

  // 切換「在支持榜顯示我」之後的本地狀態：不重抓整頁，避免閃一下骨架
  const [supportLocal, setSupportLocal] = useState<{ me: SupportMe; rows: Row[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const sMe = supportLocal?.me ?? supportMe.data;
  const rowsOf = (k: BoardKey) => (k === "support" && supportLocal?.rows) || boards[k].data;

  useEffect(() => {
    document.title = "排行榜";
  }, []);

  async function toggleShown(shown: boolean) {
    if (!sMe) return;
    setSaving(true);
    setSupportLocal({ me: { ...sMe, hidden: !shown }, rows: rowsOf("support") ?? [] });
    try {
      const { data } = await api.put<SupportMe>(
        "/api/support-rankings/me",
        { hidden: !shown },
        { skipForbiddenRedirect: true }
      );
      setSupportLocal({ me: data, rows: await fetchSupport() });
    } catch {
      setSupportLocal(null);
      toast.error("沒存成，請稍後再試");
    } finally {
      setSaving(false);
    }
  }

  const mine = (k: BoardKey) => mineOf(k, me.data, sMe ?? null);

  return (
    <Tabs
      value={tab}
      onValueChange={v => setParams(v === "level" ? {} : { tab: v }, { replace: true })}
      className="mx-auto max-w-xl gap-0 lg:grid lg:max-w-5xl lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-x-10"
    >
      <div className="lg:sticky lg:top-24">
        <PageHeader title="排行榜" art="pageRankings" />
        <TabsList className="mb-4 grid h-auto w-full grid-cols-5 gap-1 rounded-full bg-muted p-1 group-data-horizontal/tabs:h-auto lg:mb-0 lg:flex lg:flex-col lg:gap-2 lg:rounded-none lg:bg-transparent lg:p-0">
          {BOARDS.map(b => {
            const top = rowsOf(b.key)?.[0];
            const Icon = b.icon;
            return (
              <TabsTrigger
                key={b.key}
                value={b.key}
                className={cn(
                  "min-h-10 rounded-full font-heading font-bold shadow-none! data-active:bg-card data-active:text-foreground dark:data-active:border-transparent dark:data-active:bg-card",
                  "lg:min-h-16 lg:w-full lg:justify-start lg:gap-3 lg:rounded-2xl lg:border-2 lg:border-caramel-soft lg:bg-card lg:px-3 lg:py-2 lg:text-left lg:hover:border-caramel lg:data-active:border-caramel lg:data-active:bg-slot lg:dark:data-active:border-custard lg:dark:data-active:bg-slot"
                )}
              >
                <Icon aria-hidden="true" className="hidden size-6! text-currency lg:block" />
                <span className="lg:grid lg:min-w-0 lg:flex-1">
                  <span className="lg:text-base">{b.label}</span>
                  <span className="hidden min-w-0 gap-2 font-sans text-xs font-normal text-muted-foreground lg:flex">
                    {top ? (
                      <>
                        <span className="truncate">{top.name}</span>
                        <span className="shrink-0 tabular-nums">{top.value}</span>
                      </>
                    ) : (
                      "\u00a0"
                    )}
                  </span>
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>

      <div className="grid gap-4 lg:row-span-2">
        {BOARDS.map(b => (
          <TabsContent key={b.key} value={b.key} className="grid gap-4">
            <h2 className="sr-only">{b.label}排行</h2>
            <MyTicket
              boardKey={b.key}
              absent={b.absent}
              loggedIn={loggedIn}
              login={login}
              face={profile?.pictureUrl ?? null}
              name={profile?.displayName ?? "你"}
              mine={mine(b.key)}
              state={b.key === "support" ? supportMe : me}
              supportMe={sMe ?? null}
              saving={saving}
              onToggleShown={toggleShown}
            />
            <BoardBody data={boards[b.key]} rows={rowsOf(b.key)} mine={mine(b.key)} />
          </TabsContent>
        ))}
      </div>

      <nav aria-labelledby="games-h" className="mt-8 lg:col-start-1 lg:mt-6">
        <h2 id="games-h" className="mb-2 font-heading text-lg font-black">
          遊戲排名
        </h2>
        <ul className="grid grid-cols-3 gap-2 lg:grid-cols-1">
          {GAME_LINKS.map(g => (
            <li key={g.path}>
              <Link
                to={g.path}
                className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-[1.125rem] border-2 border-caramel bg-card px-2 py-2 font-heading text-sm font-bold text-card-foreground transition-[transform,background-color] outline-none hover:bg-slot focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-97 motion-reduce:transition-none motion-reduce:active:scale-100 lg:flex-row lg:justify-start lg:gap-3 lg:px-3"
              >
                <ArtSlot name={g.art} label={false} className="size-10 shrink-0 rounded-lg" />
                <span className="lg:flex-1">{g.label}</span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="hidden size-4 opacity-50 lg:block"
                />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Tabs>
  );
}

function BoardBody({
  data,
  rows,
  mine,
}: {
  data: ApiData<Row[]>;
  rows: Row[] | null;
  mine: Mine | null;
}) {
  if (!rows && data.loading) return <Skeleton className="h-96 rounded-[1.25rem]" />;
  if (!rows) return <LoadError onRetry={data.reload} />;
  if (rows.length === 0) {
    return (
      <p className="rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-6 text-center text-muted-foreground">
        還沒有人上榜
      </p>
    );
  }
  return (
    <section className="overflow-hidden rounded-[1.25rem] border-2 border-caramel bg-card">
      <div className="px-3 pt-5">
        <Podium rows={rows} mine={mine} />
      </div>
      {rows.length > 3 && <RankList rows={rows.slice(3)} mine={mine} />}
    </section>
  );
}

// 我的號碼牌：我在這一榜第幾名。登入前是登入入口；支持榜多一個「在榜上顯示我」開關。
function MyTicket({
  boardKey,
  absent,
  loggedIn,
  login,
  face,
  name,
  mine,
  state,
  supportMe,
  saving,
  onToggleShown,
}: {
  boardKey: BoardKey;
  absent: string;
  loggedIn: boolean;
  login: () => void;
  face: string | null;
  name: string;
  mine: Mine | null;
  state: ApiData<unknown>;
  supportMe: SupportMe | null;
  saving: boolean;
  onToggleShown: (shown: boolean) => void;
}) {
  const shell =
    "flex min-h-16 items-center gap-3 rounded-2xl border-2 border-dashed border-caramel bg-slot px-3 py-2";

  if (!loggedIn) {
    // 支持榜不需要登入入口：沒贊助過的人在這裡沒有名次可看
    if (boardKey === "support") return null;
    return (
      <div className={shell}>
        <p className="flex-1 text-sm">登入看你排第幾</p>
        <Button variant="outline" size="sm" onClick={login} className="min-h-10 rounded-full">
          登入
        </Button>
      </div>
    );
  }
  if (state.loading) return <Skeleton className="h-16 rounded-2xl" />;
  if (state.error) return <LoadError message="讀不到你的名次。" onRetry={state.reload} />;

  if (boardKey === "support") {
    if (!supportMe?.has_support) return null;
    return (
      <div className={shell}>
        <Face src={face} name={name} className="size-10 border-2 border-custard text-base" />
        <p className="min-w-0 flex-1">
          <span className="block font-heading text-xl font-black tabular-nums">
            {supportMe.hidden ? "已從榜上隱藏" : mine ? `你排第 ${mine.rank} 名` : "還沒上榜"}
          </span>
          <span className="text-sm text-muted-foreground tabular-nums">
            支持 {supportMe.months} 個月
          </span>
        </p>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          顯示我
          <Switch
            checked={!supportMe.hidden}
            disabled={saving}
            onCheckedChange={onToggleShown}
            aria-label="在支持榜上顯示我"
          />
        </label>
      </div>
    );
  }

  return (
    <div className={shell}>
      <Face src={face} name={name} className="size-10 border-2 border-custard text-base" />
      {mine ? (
        <>
          <p className="min-w-0 flex-1 font-heading text-xl font-black tabular-nums">
            你排第 {mine.rank} 名
          </p>
          <span className="font-heading text-lg font-black text-cherry tabular-nums">
            {mine.value}
          </span>
        </>
      ) : (
        <p className="flex-1 text-sm text-muted-foreground">{absent}</p>
      )}
    </div>
  );
}
