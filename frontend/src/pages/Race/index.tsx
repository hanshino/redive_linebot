import ArtSlot from "@/components/ArtSlot";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import api from "@/lib/api";
import { dateTimeLabel } from "@/lib/date";
import { apiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type {
  RaceBetHistoryItem,
  RaceDetail,
  RaceHistoryItem,
  RaceMyBet,
  RaceRunner,
} from "@/types/api";
import Avatar from "./Avatar";
import BetDialog, { type BetRules } from "./BetDialog";
import ResultSheet from "./ResultSheet";
import Tickets, { TicketLine } from "./Tickets";
import Track from "./Track";
import { countdown, pools, stones, tickets } from "./meta";

// 蘭德索爾盃：一頁看完整屆比賽。下注期間點跑道下注（舊的 /race/bet），
// 單屆結果是抽屜（/race/:raceId），都不離開賽場。

const get = <T,>(url: string) => api.get<T>(url).then(r => r.data);
const RULES: BetRules = { minAmount: 10, maxAmount: 1_000_000, feeRate: 0.1 };
const EVENTS_SHOWN = 5;

// 定時重抓；重抓時保留上一份資料，失敗也不清掉
function usePoll<T>(url: string | null, ms: number | null) {
  const [state, setState] = useState<{ url: string | null; data: T | null; failed: boolean }>({
    url: null,
    data: null,
    failed: false,
  });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    const load = () =>
      get<T>(url)
        .then(data => alive && setState({ url, data, failed: false }))
        .catch(
          () => alive && setState(s => ({ url, data: s.url === url ? s.data : null, failed: true }))
        );
    load();
    const id = ms ? setInterval(load, ms) : undefined;
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url, ms, nonce]);
  const mine = state.url === url;
  return {
    data: mine ? state.data : null,
    failed: mine && state.failed,
    refresh: () => setNonce(n => n + 1),
  };
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export default function Race() {
  const { loggedIn, login } = useLiff();
  const { raceId } = useParams();
  const navigate = useNavigate();

  // 截止時間要先知道才能決定輪詢頻率，所以存成 state；倒數在下注期間每秒走
  const [closesAt, setClosesAt] = useState<number | null>(null);
  const now = useNow(closesAt !== null ? 1000 : 60_000);
  const closed = closesAt !== null && now >= closesAt;

  const [pollMs, setPollMs] = useState<number | null>(null);
  const cur = usePoll<RaceDetail | { race: null }>("/api/race/current", pollMs);
  const d = cur.data?.race ? (cur.data as RaceDetail) : null;
  const status = d?.race.status;

  // 下注期間一分鐘更新一次賠率；截止後等排程開跑；比賽中每回合一分鐘
  const wantMs =
    status === "running" ? 20_000 : status === "betting" ? (closed ? 10_000 : 60_000) : null;
  if (wantMs !== pollMs) setPollMs(wantMs);
  const end =
    d?.race.status === "betting" && d.race.betting_end_at
      ? Date.parse(d.race.betting_end_at)
      : null;
  if (end !== closesAt) setClosesAt(end);

  const activeId = d && d.race.status !== "finished" ? d.race.id : null;
  const myBets = usePoll<{ bets: RaceMyBet[] }>(
    loggedIn && activeId ? `/api/race/current/my-bets?race=${activeId}` : null,
    null
  );
  const balance = usePoll<{ total: number | string }>(
    loggedIn && status === "betting" ? "/api/inventory/total-god-stone" : null,
    null
  );
  // 網址帶上比賽狀態：開跑、跑完時重抓紀錄與歷屆冠軍（後端不看這個參數）
  const myHistory = usePoll<{ bets: RaceBetHistoryItem[] }>(
    loggedIn ? `/api/race/my-history?limit=40&s=${status ?? ""}` : null,
    null
  );
  const history = usePoll<{ history: RaceHistoryItem[] }>(
    `/api/race/history?limit=10&s=${status ?? ""}`,
    null
  );

  const [betOn, setBetOn] = useState<RaceRunner | null>(null);
  const [allEvents, setAllEvents] = useState(false);

  useEffect(() => {
    document.title = "蘭德索爾盃";
  }, []);

  const rules = d?.betRules ?? RULES;
  const pool = useMemo(() => pools(d?.odds ?? []), [d?.odds]);
  const mine = useMemo(() => {
    const m = new Map<number, number>();
    for (const b of myBets.data?.bets ?? [])
      m.set(b.runner_id, (m.get(b.runner_id) ?? 0) + b.amount);
    return m;
  }, [myBets.data]);
  const myTickets = useMemo(() => tickets(myHistory.data?.bets ?? []), [myHistory.data]);
  const ticketOf = (id: number) => myTickets.find(t => t.raceId === id);
  const stoneCount = balance.data ? Number(balance.data.total) : null;
  const canBet = status === "betting" && !closed && loggedIn;

  const place = async (r: RaceRunner, amount: number) => {
    try {
      const res = await api.post<{ success: boolean; error?: string }>("/api/race/bet", {
        raceId: d!.race.id,
        runnerId: r.id,
        amount,
      });
      if (!res.data.success) return res.data.error ?? "下注失敗";
    } catch (e) {
      return apiError(e).message ?? "下注失敗，請檢查網路後再試一次。";
    }
    toast.success(`押了 ${r.character_name} ${stones(amount)}`);
    setBetOn(null);
    cur.refresh();
    myBets.refresh();
    balance.refresh();
    myHistory.refresh();
    return null;
  };

  const winner = d?.runners.find(r => r.id === d.race.winner_runner_id);
  const staked = [...mine.values()].reduce((s, n) => s + n, 0);
  const events = [...(d?.events ?? [])].reverse();
  const finishedTicket = d?.race.status === "finished" ? ticketOf(d.race.id) : undefined;

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto grid max-w-xl gap-6 text-stage-foreground lg:max-w-5xl lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-x-10">
        <div className="grid gap-4">
          <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <div className="flex items-center gap-3">
              <ArtSlot
                name="race"
                dark
                label={false}
                className="size-14 shrink-0 rounded-2xl border-2 border-custard/60"
              />
              <h1 className="font-heading text-2xl font-black text-custard">
                蘭德索爾盃
                {d && (
                  <span className="ml-2 text-base text-stage-foreground/75">第 {d.race.id} 屆</span>
                )}
              </h1>
            </div>
            {stoneCount !== null && Number.isFinite(stoneCount) && (
              <p className="flex h-8 items-center rounded-full bg-custard/15 px-3 font-heading text-sm font-bold text-custard tabular-nums">
                <span className="sr-only">女神石餘額</span>
                {stones(stoneCount)}
              </p>
            )}
          </header>

          {!cur.data && !cur.failed && (
            <Skeleton className="h-96 rounded-[20px] bg-stage-foreground/10" />
          )}
          {!cur.data && cur.failed && (
            <LoadError onRetry={cur.refresh} className="bg-background text-foreground" />
          )}
          {cur.data && !d && (
            <p className="rounded-2xl bg-background p-4 text-sm text-foreground">
              還沒有比賽。每天早上 8 點，沒有比賽在跑就會開新的一屆。
            </p>
          )}

          {d && (
            <>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" aria-live="polite">
                {status === "betting" && !closed && (
                  <>
                    <Phase className="bg-cherry text-primary-foreground">下注中</Phase>
                    <span>
                      還有 <b className="font-heading tabular-nums">{countdown(closesAt! - now)}</b>{" "}
                      截止
                    </span>
                    <span className="text-stage-foreground/70 tabular-nums">
                      {dateTimeLabel(d.race.betting_end_at!)}
                    </span>
                  </>
                )}
                {status === "betting" && closed && (
                  <>
                    <Phase className="bg-custard text-on-custard">準備起跑</Phase>
                    <span>下注截止，馬上開跑</span>
                  </>
                )}
                {status === "running" && (
                  <>
                    <Phase className="bg-custard text-on-custard">比賽中</Phase>
                    <span className="tabular-nums">
                      第 {d.race.round} 回合，終點 {d.trackLength} 格
                    </span>
                  </>
                )}
                {status === "finished" && (
                  <>
                    <Phase className="bg-stage-foreground/15 text-stage-foreground">已結束</Phase>
                    <span>
                      {winner ? `${winner.character_name} 奪冠` : "比賽結束"}，跑了 {d.race.round}{" "}
                      回合
                    </span>
                  </>
                )}
              </p>

              <Track
                runners={d.runners}
                trackLength={d.trackLength}
                status={d.race.status}
                winnerId={d.race.winner_runner_id}
                pool={pool}
                feeRate={rules.feeRate}
                mine={mine}
                onBet={canBet ? setBetOn : undefined}
              />

              {status === "betting" && !closed && !loggedIn && (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-background p-4 text-sm text-foreground">
                  登入就能押你看好的角色。
                  <Button onClick={login}>登入</Button>
                </div>
              )}

              {loggedIn && activeId && staked > 0 && (
                <p className="rounded-2xl bg-background p-4 text-sm text-foreground">
                  你押了 {mine.size} 位，共{" "}
                  <b className="font-heading tabular-nums">{stones(staked)}</b>
                </p>
              )}
              {canBet && staked === 0 && myBets.data && (
                <p className="text-sm text-stage-foreground/75">
                  點一條跑道押注。押中冠軍的人平分獎池（抽成 {Math.round(rules.feeRate * 100)}%）。
                </p>
              )}

              {status === "finished" && (
                <div className="grid gap-3 rounded-2xl bg-background p-4 text-sm text-foreground">
                  {finishedTicket && (
                    <p>
                      <TicketLine t={finishedTicket} />
                    </p>
                  )}
                  {d.settlement && d.settlement.totalPool > 0 && (
                    <p className="text-muted-foreground">
                      獎池 {stones(d.settlement.totalPool)}，
                      {d.settlement.multiplier
                        ? `押中的人每顆拿回 ${Number(d.settlement.multiplier).toFixed(2)}`
                        : "沒人押中冠軍，全數退回"}
                      ，{d.betStats?.totalBettors ?? 0} 人下注。
                    </p>
                  )}
                  <p className="text-muted-foreground">下一屆在早上 8 點開放下注。</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="grid gap-6 lg:pt-11">
          {d && status !== "betting" && (
            <section aria-labelledby="events-h" className="grid gap-3">
              <h2 id="events-h" className="font-heading text-lg font-black text-custard">
                賽況
              </h2>
              {events.length === 0 ? (
                <p className="text-sm text-stage-foreground/75">一路平安，還沒有意外。</p>
              ) : (
                <ol className="rounded-2xl bg-background px-3 text-sm text-foreground">
                  {(allEvents ? events : events.slice(0, EVENTS_SHOWN)).map(e => (
                    <li
                      key={e.id}
                      className="grid grid-cols-[3.5rem_1fr] gap-2 border-b-2 border-dashed border-caramel-soft py-2.5 last:border-0"
                    >
                      <span className="text-muted-foreground tabular-nums">第 {e.round} 回</span>
                      <span>{e.description}</span>
                    </li>
                  ))}
                </ol>
              )}
              {events.length > EVENTS_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllEvents(v => !v)}
                  aria-expanded={allEvents}
                  className="min-h-11 justify-self-start rounded-full px-2 text-sm font-bold text-custard outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {allEvents ? "收起" : `看全部 ${events.length} 則`}
                </button>
              )}
            </section>
          )}

          {loggedIn && (
            <section aria-labelledby="mine-h" className="grid gap-3">
              <h2 id="mine-h" className="font-heading text-lg font-black text-custard">
                我的下注
              </h2>
              {!myHistory.data && !myHistory.failed && (
                <Skeleton className="h-32 rounded-2xl bg-stage-foreground/10" />
              )}
              {!myHistory.data && myHistory.failed && (
                <LoadError onRetry={myHistory.refresh} className="bg-background text-foreground" />
              )}
              {myHistory.data && myTickets.length === 0 && (
                <p className="text-sm text-stage-foreground/75">還沒押過。</p>
              )}
              {myTickets.length > 0 && (
                <Tickets items={myTickets} onOpen={id => navigate(`/race/${id}`)} />
              )}
            </section>
          )}

          <section aria-labelledby="past-h" className="grid gap-3">
            <h2 id="past-h" className="font-heading text-lg font-black text-custard">
              歷屆冠軍
            </h2>
            {!history.data && !history.failed && (
              <Skeleton className="h-48 rounded-2xl bg-stage-foreground/10" />
            )}
            {!history.data && history.failed && (
              <LoadError onRetry={history.refresh} className="bg-background text-foreground" />
            )}
            {history.data?.history.length === 0 && (
              <p className="text-sm text-stage-foreground/75">還沒有跑完的比賽。</p>
            )}
            {!!history.data?.history.length && (
              <ol className="rounded-2xl bg-background px-3 text-foreground">
                {history.data.history.map(h => (
                  <li
                    key={h.id}
                    className="border-b-2 border-dashed border-caramel-soft last:border-0"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/race/${h.id}`)}
                      className="flex min-h-12 w-full items-center gap-3 py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      <span className="w-14 shrink-0 font-heading font-black text-muted-foreground tabular-nums">
                        第 {h.id} 屆
                      </span>
                      <Avatar src={h.winner_avatar} name={h.winner_name} className="size-8" />
                      <span className="min-w-0 flex-1 truncate font-bold">{h.winner_name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {dateTimeLabel(h.finished_at).slice(5, 10)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <BetDialog
        runner={betOn}
        onClose={() => setBetOn(null)}
        pool={pool}
        rules={rules}
        stake={betOn ? (mine.get(betOn.id) ?? 0) : 0}
        balance={stoneCount !== null && Number.isFinite(stoneCount) ? stoneCount : null}
        onPlace={place}
      />
      <ResultSheet
        raceId={raceId}
        onClose={() => navigate("/race", { replace: true })}
        ticket={ticketOf}
      />
    </>
  );
}

function Phase({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 font-heading text-xs font-black",
        className
      )}
    >
      {children}
    </span>
  );
}
