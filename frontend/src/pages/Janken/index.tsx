import ArtSlot from "@/components/ArtSlot";
import { useEffect, useState } from "react";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type { JankenBounty, JankenMatch, JankenMe, JankenRanking, JankenTier } from "@/types/api";
import { ago, stones } from "@/lib/format";

// 猜拳：段位之路（我在梯子的哪一階）＋懸賞告示板＋全服剛剛的對戰。
// 對戰本身在 LINE 群組裡打，這頁是場外。

const get = <T,>(url: string) => api.get<T>(url).then(r => r.data);
// 每 30 秒重抓一次；失敗時留著上一次的資料
function usePolled<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      get<T>(url)
        .then(d => alive && (setData(d), setAt(Date.now()), setFailed(false)))
        .catch(() => alive && setFailed(true));
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url]);
  return { data, failed, at };
}

export default function Janken() {
  const { loggedIn } = useLiff();
  const me = useApiData(() => get<JankenMe>("/api/janken/me"), loggedIn, [loggedIn]);
  const bounties = usePolled<JankenBounty[]>("/api/janken/bounties");
  const matches = usePolled<JankenMatch[]>("/api/janken/recent-matches");
  const ranking = useApiData(
    () => get<{ items: JankenRanking[] }>("/api/janken/rankings"),
    true,
    []
  );

  useEffect(() => {
    document.title = "猜拳";
  }, []);

  const rating = me.data?.rating;
  const now = matches.at;

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto grid max-w-xl gap-6 text-stage-foreground lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-x-10">
        <div className="grid gap-4">
          <header className="flex items-center gap-3">
            <ArtSlot
              name="janken"
              dark
              label={false}
              className="size-14 shrink-0 rounded-2xl border-2 border-custard/60"
            />
            <div>
              <h1 className="font-heading text-2xl font-black text-custard">猜拳</h1>
              {me.data?.seasonId && (
                <p className="text-sm text-stage-foreground/75">第 {me.data.seasonId} 賽季</p>
              )}
            </div>
          </header>

          {!loggedIn && (
            <p className="text-sm text-stage-foreground/75">登入後就能看到自己的段位。</p>
          )}
          {loggedIn && me.loading && <Skeleton className="h-24 rounded-2xl" />}
          {me.error && <LoadError onRetry={me.reload} />}
          {rating && (
            <section
              aria-label="我的段位"
              className="flex items-center gap-4 rounded-2xl bg-background p-4 text-foreground"
            >
              <p className="grid size-16 shrink-0 place-items-center rounded-2xl border-3 border-caramel bg-custard px-1 text-center font-heading text-sm leading-tight font-black text-on-custard">
                {me.data!.tiers.find(t => t.key === rating.tierKey)?.name ?? rating.rankLabel}
              </p>
              <div className="min-w-0">
                <p className="font-heading text-3xl font-black tabular-nums">
                  {rating.elo.toLocaleString()}
                  <span className="sr-only"> 分</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  全服第 {rating.serverRank} 名，{rating.winCount} 勝 {rating.loseCount} 敗{" "}
                  {rating.drawCount} 平
                </p>
                {rating.streak > 0 && (
                  <p className="mt-1 font-heading text-sm font-bold text-cherry">
                    現在 {rating.streak} 連勝
                    {rating.bounty > 0 && `，身上懸賞 ${stones(rating.bounty)}`}
                  </p>
                )}
              </div>
            </section>
          )}
          {me.data && !rating && (
            <p className="flex items-center gap-3 rounded-2xl bg-background p-4 text-sm text-foreground">
              <ArtSlot
                name="miyakoEmpty"
                label={false}
                className="h-24 w-auto shrink-0 bg-transparent"
              />
              <span>還沒打過猜拳。在群組輸入「#決鬥 @對手 100」押 100 顆女神石開打。</span>
            </p>
          )}

          {me.data && <Ladder tiers={me.data.tiers} elo={rating?.elo ?? null} />}
          {me.data && (
            <p className="text-xs text-stage-foreground/70">
              只有下注的場次會動段位分，押越多動越多。
            </p>
          )}
        </div>

        <div className="grid gap-6 lg:row-span-2 lg:pt-16">
          <section aria-labelledby="bounty-h" className="grid gap-3">
            <div>
              <h2 id="bounty-h" className="font-heading text-lg font-black text-custard">
                懸賞
              </h2>
              <p className="text-xs text-stage-foreground/70">
                打贏他就拿走懸賞，最多拿到押注的 5 倍。
              </p>
            </div>
            {!bounties.data && !bounties.failed && <Skeleton className="h-40 rounded-2xl" />}
            {bounties.failed && !bounties.data && (
              <p className="text-sm text-stage-foreground/75">懸賞讀不到，等一下會再試。</p>
            )}
            {bounties.data?.length === 0 && (
              <p className="text-sm text-stage-foreground/75">現在沒有人身上有懸賞。</p>
            )}
            {!!bounties.data?.length && (
              <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-3 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
                {bounties.data.map((b, i) => (
                  <li
                    key={`${b.displayName}-${i}`}
                    className={cn(
                      "grid w-36 shrink-0 snap-start justify-items-center gap-0.5 rounded-md bg-background px-2 py-3 sm:w-auto text-center text-foreground shadow-[0_4px_0_var(--color-caramel-soft)]",
                      i % 2 ? "rotate-1" : "-rotate-1"
                    )}
                  >
                    <span className="font-heading text-sm font-black text-cherry">懸賞</span>
                    <span className="w-full truncate font-heading font-bold">{b.displayName}</span>
                    <span className="text-xs text-muted-foreground">{b.streak} 連勝中</span>
                    <span className="font-heading text-lg font-black tabular-nums">
                      {stones(b.bounty)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="feed-h" className="grid gap-3">
            <h2 id="feed-h" className="font-heading text-lg font-black text-custard">
              剛剛的對戰
            </h2>
            {!matches.data && !matches.failed && <Skeleton className="h-60 rounded-2xl" />}
            {matches.failed && !matches.data && (
              <p className="text-sm text-stage-foreground/75">對戰紀錄讀不到，等一下會再試。</p>
            )}
            {matches.data?.length === 0 && (
              <p className="text-sm text-stage-foreground/75">最近沒有人打猜拳。</p>
            )}
            {!!matches.data?.length && (
              <ol className="rounded-2xl bg-background px-3 text-foreground">
                {matches.data.map(m => (
                  <MatchRow key={m.id} m={m} now={now} />
                ))}
              </ol>
            )}
          </section>
        </div>
        <section aria-labelledby="rank-h" className="grid gap-3 lg:col-start-1">
          <h2 id="rank-h" className="font-heading text-lg font-black text-custard">
            排名
          </h2>
          {ranking.loading && <Skeleton className="h-60 rounded-2xl" />}
          {ranking.error && <LoadError onRetry={ranking.reload} />}
          {ranking.data?.items.length === 0 && (
            <p className="text-sm text-stage-foreground/75">這季還沒有人上榜。</p>
          )}
          {!!ranking.data?.items.length && (
            <ol className="rounded-2xl bg-background px-3 text-foreground">
              {ranking.data.items.map(r => (
                <li
                  key={r.rank}
                  className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 border-b-2 border-dashed border-caramel-soft py-2 text-sm last:border-0"
                >
                  <span
                    className={cn(
                      "font-heading font-black tabular-nums",
                      r.rank <= 3 ? "text-cherry" : "text-muted-foreground"
                    )}
                  >
                    {r.rank}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{r.displayName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {r.winCount} 勝 {r.loseCount} 敗，勝率 {r.winRate}%
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-heading font-black tabular-nums">
                      {r.elo.toLocaleString()}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.rankLabel.split(" ")[0]}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

function Ladder({ tiers, elo }: { tiers: JankenTier[]; elo: number | null }) {
  const cur = elo === null ? -1 : tiers.findLastIndex(t => elo >= t.minElo);
  return (
    <ol aria-label="段位" className="relative grid gap-2 pl-6">
      <span
        aria-hidden="true"
        className="absolute top-4 bottom-4 left-2 w-1 rounded-full bg-gradient-to-b from-custard to-caramel"
      />
      {tiers
        .map((t, i) => ({ t, i }))
        .reverse()
        .map(({ t, i }) => {
          const on = i === cur;
          const next = i === cur + 1 && elo !== null;
          return (
            <li
              key={t.key}
              aria-current={on ? "step" : undefined}
              className={cn(
                "relative flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm",
                on ? "bg-background text-foreground" : "bg-stage-foreground/8",
                i < cur && "text-stage-foreground/55"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 -left-3.5 -translate-1/2 rounded-full ring-3 ring-stage",
                  on ? "size-3.5 bg-cherry" : "size-2.5 bg-caramel"
                )}
              />
              <b className="font-heading">{t.name}</b>
              <span className="tabular-nums">
                {on
                  ? `現在 ${elo!.toLocaleString()}`
                  : next
                    ? `${t.minElo.toLocaleString()}，還差 ${(t.minElo - elo!).toLocaleString()}`
                    : t.minElo.toLocaleString()}
              </span>
            </li>
          );
        })}
    </ol>
  );
}

function Side({ s, align }: { s: JankenMatch["player1"]; align: "left" | "right" }) {
  const win = s.result === "win";
  return (
    <span className={cn("min-w-0", align === "right" && "text-right")}>
      <span
        className={cn(
          "flex items-center gap-1",
          align === "right" && "flex-row-reverse",
          win && "font-heading font-black text-cherry"
        )}
      >
        <span className="truncate">{s.displayName}</span>
        {win && (
          <span className="shrink-0 rounded-full bg-cherry px-1.5 text-[11px] leading-5 text-primary-foreground">
            勝
          </span>
        )}
      </span>
      <span className="block text-xs text-muted-foreground">{s.choice}</span>
    </span>
  );
}

function MatchRow({ m, now }: { m: JankenMatch; now: number }) {
  const draw = m.player1.result === "draw";
  const loser = m.player1.result === "lose" ? m.player1 : m.player2;
  return (
    <li className="border-b-2 border-dashed border-caramel-soft py-2.5 text-sm last:border-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <Side s={m.player1} align="left" />
        <span className="grid justify-items-center text-xs text-muted-foreground">
          <span className="font-heading font-black">{draw ? "平手" : "VS"}</span>
          {m.betAmount > 0 && <span className="tabular-nums">{stones(m.betAmount)}</span>}
          <span className="text-[11px]">{ago(m.createdAt, now)}</span>
        </span>
        <Side s={m.player2} align="right" />
      </div>
      {!draw && (m.streakBroken ?? 0) >= 2 && (
        <p className="mt-1 text-center text-xs text-muted-foreground">
          終結 {loser.displayName} 的 {m.streakBroken} 連勝
          {m.bountyWon ? `，拿走懸賞 ${stones(m.bountyWon)}` : ""}
        </p>
      )}
    </li>
  );
}
