import { useCallback, useEffect, useState } from "react";
import { FlagIcon } from "lucide-react";
import ArtSlot from "@/components/ArtSlot";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type {
  WorldBossAttackResult,
  WorldBossLeaderboard,
  WorldBossMe,
  WorldBossStatus,
} from "@/types/api";
import Board from "./Board";
import Ranking from "./Ranking";
import Relay from "./Relay";
import { JOBS, fmt, tierOf, timeLeft } from "./meta";

// 世界王：全服一起打的五隻王。左邊是討伐板（選王、出手、看結果），
// 右邊是這一季的我與排名（名次直接對到獎勵）。所有端點都要登入。

// 定時重抓；重抓與失敗都保留上一份資料，不閃白
function useLive<T>(url: string, enabled: boolean, everyMs: number) {
  const [state, setState] = useState<{ data: T | null; failed: boolean; loaded: boolean }>({
    data: null,
    failed: false,
    loaded: false,
  });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const load = () =>
      api
        .get<T>(url)
        .then(r => alive && setState({ data: r.data, failed: false, loaded: true }))
        .catch(() => alive && setState(s => ({ ...s, failed: true, loaded: true })));
    load();
    const id = everyMs ? setInterval(load, everyMs) : undefined;
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url, enabled, everyMs, nonce]);
  const refresh = useCallback(() => setNonce(n => n + 1), []);
  const set = useCallback((data: T) => setState({ data, failed: false, loaded: true }), []);
  return { ...state, refresh, set };
}

export default function Worldboss() {
  const { loggedIn, login, profile, liffContext } = useLiff();
  const status = useLive<WorldBossStatus>("/api/world-boss/status", loggedIn, 20_000);
  const me = useLive<WorldBossMe>("/api/world-boss/me", loggedIn, 0);
  const board = useLive<WorldBossLeaderboard>("/api/world-boss/leaderboard", loggedIn, 60_000);
  const [relayOpen, setRelayOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    document.title = "世界王";
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // 從群組打開時帶上群組，擊破才會在那個群組公告（後端會再驗證）
  const ctx = liffContext as { type?: string; groupId?: string };
  const groupId = ctx.type === "group" && ctx.groupId ? ctx.groupId : null;

  const onAttacked = (r: WorldBossAttackResult) => {
    if (r.status) status.set(r.status);
    else status.refresh();
    me.refresh();
    board.refresh();
  };

  const s = status.data;
  const cur = me.data?.current ?? null;
  const reward = me.data?.latestReward ?? null;

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto grid max-w-xl gap-5 text-stage-foreground lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-10">
        <header className="lg:col-span-2">
          <h1 className="font-heading text-2xl font-black text-custard md:text-3xl">世界王</h1>
          {s && (
            <p className="flex flex-wrap gap-x-3 text-sm text-stage-foreground/75">
              <span>{s.season.name}</span>
              <span>第 {s.cycleNo} 輪</span>
              <span>{timeLeft(s.season.end_time, now)}</span>
            </p>
          )}
          {s?.season.announcement && (
            <p className="mt-2 text-sm whitespace-pre-line">{s.season.announcement}</p>
          )}
        </header>

        {!loggedIn && (
          <div className="grid gap-4 lg:col-span-2 lg:max-w-xl">
            <ArtSlot
              name="worldboss"
              dark
              label={false}
              fluid
              className="h-36 w-full rounded-[20px]"
            />
            <p>五隻王全服一起打，打倒一輪再來一輪，賽季結束照名次發女神石。</p>
            <Button size="lg" onClick={login} className="justify-self-start">
              登入出手
            </Button>
          </div>
        )}

        {loggedIn && (
          <div className="grid gap-4 lg:sticky lg:top-24">
            {!status.loaded && (
              <Skeleton className="h-[28rem] rounded-[20px] bg-stage-foreground/10" />
            )}
            {status.failed && !s && <LoadError onRetry={status.refresh} />}
            {status.loaded && !status.failed && !s && (
              <div className="grid gap-3 rounded-[20px] border-2 border-dashed border-custard/50 p-5">
                <p className="font-heading text-lg font-black text-custard">目前沒有進行中的賽季</p>
                <p className="text-sm text-stage-foreground/75">
                  新賽季開打時，群組輸入 #世界王 就看得到。
                </p>
              </div>
            )}
            {s && (
              <Board
                status={s}
                me={cur}
                groupId={groupId}
                onAttacked={onAttacked}
                onStale={status.refresh}
              />
            )}
            {s && me.failed && !me.data && (
              <LoadError message="讀不到你的體力，暫時不能出手。" onRetry={me.refresh} />
            )}
          </div>
        )}

        {loggedIn && (
          <div className="grid gap-5">
            {cur && (
              <section
                aria-label="我這一季"
                className="grid gap-3 rounded-[20px] bg-background p-4 text-foreground"
              >
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">
                      {JOBS[cur.jobKey]?.name ?? cur.jobKey} Lv.{cur.level}
                    </p>
                    <p className="font-heading text-3xl font-black tabular-nums">
                      {fmt(cur.totalScore)}
                      <span className="ml-1 text-base font-bold">分</span>
                    </p>
                  </div>
                  <MyRank rank={cur.ranking} tiers={board.data?.tiers ?? []} />
                </div>
                <dl className="grid grid-cols-3 border-t-2 border-dashed border-caramel-soft pt-3 text-center text-sm">
                  {(
                    [
                      ["出手", cur.score.direct],
                      ["助攻", cur.score.assist],
                      ["接力", cur.score.relay],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="font-heading font-bold tabular-nums">{fmt(v)}</dd>
                    </div>
                  ))}
                </dl>
                {JOBS[cur.jobKey]?.leaves && (
                  <p className="flex gap-2 text-sm text-muted-foreground">
                    <FlagIcon className="mt-0.5 size-4 shrink-0 text-currency" aria-hidden="true" />
                    {JOBS[cur.jobKey].leaves}
                  </p>
                )}
                <Button variant="outline" onClick={() => setRelayOpen(true)}>
                  接力紀錄
                  <span className="text-muted-foreground tabular-nums">
                    {cur.effects.left.length + cur.effects.taken.length}
                  </span>
                </Button>
              </section>
            )}
            {loggedIn && !me.loaded && (
              <Skeleton className="h-40 rounded-[20px] bg-stage-foreground/10" />
            )}

            {reward && (!cur || String(reward.seasonId) !== String(cur.seasonId)) && (
              <section
                aria-label="上一季結果"
                className="rounded-[20px] border-2 border-custard/60 p-4"
              >
                <p className="text-sm text-stage-foreground/75">{reward.seasonName}</p>
                <p className="font-heading text-lg font-black">
                  第 {reward.ranking} 名
                  {reward.stoneAmount > 0 && (
                    <span className="text-custard">
                      ，拿到 ◆{reward.stoneAmount.toLocaleString()}
                    </span>
                  )}
                </p>
                {reward.titleName && <p className="text-sm">稱號「{reward.titleName}」</p>}
              </section>
            )}

            {s && (
              <Ranking
                data={board.data}
                loading={!board.loaded}
                failed={board.failed && !board.data}
                onRetry={board.refresh}
                myId={profile?.userId ?? null}
                myRank={cur?.ranking ?? null}
                myScore={cur?.totalScore ?? null}
              />
            )}
          </div>
        )}
      </div>

      {cur && (
        <InfoSheet
          open={relayOpen}
          onOpenChange={setRelayOpen}
          title="接力紀錄"
          description="你留下的鼓舞旗與封印被誰接走，以及你接到誰的"
        >
          <Relay effects={cur.effects} />
        </InfoSheet>
      )}
    </>
  );
}

function MyRank({ rank, tiers }: { rank: number | null; tiers: WorldBossLeaderboard["tiers"] }) {
  if (rank === null) {
    return <p className="text-right text-sm text-muted-foreground">還沒出手</p>;
  }
  const tier = tierOf(tiers, rank);
  return (
    <p className="shrink-0 text-right">
      <span
        className={cn(
          "block font-heading text-2xl font-black tabular-nums",
          rank <= 3 && "text-cherry"
        )}
      >
        第 {rank} 名
      </span>
      {tier && tier.stone > 0 && (
        <span className="block text-xs text-muted-foreground">現在可拿 ◆{tier.stone}</span>
      )}
    </p>
  );
}
