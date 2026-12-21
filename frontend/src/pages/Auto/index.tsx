import ArtSlot from "@/components/ArtSlot";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { taipeiToday } from "@/lib/date";
import type { AutoHistoryItem, AutoMatchDay, AutoPreference, MatchPreference } from "@/types/api";
import {
  BossStop,
  FateStop,
  GachaStop,
  LockNote,
  MatchStop,
  Result,
  Stop,
  Timeline,
} from "./Stops";
import { gachaSummary, matchSummary, shortDate, taipeiDate } from "./meta";

// 自動化：今晚的班表。舊的 /auto/settings、/auto/match、/auto/history 合成這一頁，
// 每一站同時是開關與那一晚的結果。

const get = <T,>(url: string, params?: object) => api.get<T>(url, { params }).then(r => r.data);

type Night = {
  fate: number;
  match: AutoMatchDay | null;
  boss: string | null;
  gacha: { chip: string; text: string } | null;
};

const bossText = (s: { hits: number; skill_hits: number; cost_spent: number }) =>
  `出了 ${s.hits} 刀${s.skill_hits ? `（技能 ${s.skill_hits}）` : ""}，用掉 ${s.cost_spent} 額度`;

// 把各來源的紀錄依台北日期歸到每一晚
function groupNights(items: AutoHistoryItem[], matches: AutoMatchDay[]) {
  const nights = new Map<string, Night>();
  const at = (d: string) => {
    if (!nights.has(d)) nights.set(d, { fate: 0, match: null, boss: null, gacha: null });
    return nights.get(d)!;
  };
  for (const it of items) {
    if (it.type === "janken") at(taipeiDate(it.occurred_at)).fate += 1;
    if (it.type === "worldboss") at(taipeiDate(it.summary.run_date)).boss = bossText(it.summary);
    if (it.type === "gacha") at(taipeiDate(it.summary.run_date)).gacha = gachaSummary(it);
  }
  for (const m of matches) at(m.run_date).match = m;
  return nights;
}

const PREF_ERRORS: Record<string, string> = {
  entitlement_missing: "需要月卡 Plus 才能開啟",
};

export default function Auto() {
  const [today] = useState(taipeiToday);
  const [now, setNow] = useState(() => Date.now());
  const [night, setNight] = useState("today");

  const pref = useApiData(() => get<AutoPreference>("/api/auto-preference"), true, []);
  const matchPrefs = useApiData(
    () =>
      Promise.all([
        get<MatchPreference>("/api/auto-preference/match"),
        get<MatchPreference>("/api/auto-preference/match-bet"),
      ]),
    true,
    []
  );
  const todayMatch = useApiData(() => get<AutoMatchDay>("/api/janken/auto-match/today"), true, []);
  const history = useApiData(
    () =>
      Promise.all([
        get<{ items: AutoHistoryItem[] }>("/api/auto-history", { limit: 60 }),
        get<{ items: AutoMatchDay[] }>("/api/janken/auto-match/history", { limit: 30 }),
      ]),
    true,
    []
  );

  // 開關改完先畫上去，失敗再退回
  const [local, setLocal] = useState<AutoPreference | null>(null);
  const [localMatch, setLocalMatch] = useState<{ match?: MatchPreference; bet?: MatchPreference }>(
    {}
  );
  const p = local ?? pref.data;

  useEffect(() => {
    document.title = "自動化";
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const nights = useMemo(
    () => (history.data ? groupNights(history.data[0].items, history.data[1].items) : null),
    [history.data]
  );
  const pastDates = nights
    ? [...nights.keys()]
        .filter(d => d < today)
        .sort()
        .reverse()
        .slice(0, 6)
    : [];

  const patch = (fields: Partial<AutoPreference>) => {
    if (!p) return;
    const prev = p;
    setLocal({ ...p, ...fields });
    api
      .put<AutoPreference>("/api/auto-preference", fields, { skipForbiddenRedirect: true })
      .then(r => setLocal(r.data))
      .catch(err => {
        setLocal(prev);
        toast.error(PREF_ERRORS[apiError(err).message ?? ""] ?? "沒存成，請稍後再試");
      });
  };

  const tonight = nights?.get(today);
  const match = localMatch.match ?? matchPrefs.data?.[0];
  const bet = localMatch.bet ?? matchPrefs.data?.[1];
  const entitled = p && Object.values(p.entitlements).some(Boolean);
  const past = night !== "today" ? nights?.get(night) : null;

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto grid max-w-xl gap-4 text-stage-foreground lg:max-w-4xl lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-x-10">
        <div className="grid gap-4">
          <header className="flex items-center gap-3">
            <ArtSlot
              name="pageAuto"
              dark
              label={false}
              className="size-14 shrink-0 rounded-2xl border-2 border-custard/60"
            />
            <div>
              <h1 className="font-heading text-2xl font-black text-custard">今晚的班表</h1>
              <p className="text-sm text-stage-foreground/75">
                {night === "today" ? "布丁照這張表幫你跑" : `${shortDate(night)} 那晚的結果`}
              </p>
            </div>
          </header>

          {pastDates.length > 0 && (
            <div className="lg:hidden">
              <FilterChips
                label="選哪一晚"
                onStage
                value={night}
                onChange={setNight}
                chips={[
                  { key: "today", label: "今晚" },
                  ...pastDates.map(d => ({ key: d, label: shortDate(d) })),
                ]}
              />
            </div>
          )}

          {pref.loading && <Skeleton className="h-96 rounded-3xl bg-stage-foreground/10" />}
          {pref.error && (
            <LoadError
              className="bg-background text-foreground"
              message="自動設定載入失敗。"
              onRetry={pref.reload}
            />
          )}

          {p && night === "today" && (
            <>
              {!entitled && <LockNote />}
              <Timeline>
                <FateStop p={p} patch={patch} count={tonight?.fate ?? 0} />
                {match && bet ? (
                  <MatchStop
                    match={match}
                    bet={bet}
                    today={todayMatch.data}
                    now={now}
                    onSaved={(kind, v) =>
                      setLocalMatch(m => ({ ...m, [kind === "match" ? "match" : "bet"]: v }))
                    }
                  />
                ) : (
                  <Stop time="21:00" dim>
                    {matchPrefs.error ? (
                      <LoadError message="配對設定載入失敗。" onRetry={matchPrefs.reload} />
                    ) : (
                      <Skeleton className="h-20 rounded-xl" />
                    )}
                  </Stop>
                )}
                <BossStop p={p} patch={patch} result={tonight?.boss ?? null} />
                <GachaStop p={p} patch={patch} result={tonight?.gacha ?? null} />
              </Timeline>
            </>
          )}

          {night !== "today" && (
            <Timeline>
              <Stop time="隨時" dim={!past?.fate}>
                <p className="font-heading font-bold">被挑戰時自動出拳</p>
                <Result text={past?.fate ? `代出 ${past.fate} 次` : "這天沒有代出"} />
              </Stop>
              <Stop time="21:00" dim={!past?.match}>
                <p className="font-heading font-bold">自動配對猜拳</p>
                {past?.match ? (
                  <Result {...matchSummary(past.match)} />
                ) : (
                  <Result text="這晚沒有參加" />
                )}
              </Stop>
              <Stop time="23:30" dim={!past?.boss}>
                <p className="font-heading font-bold">世界王自動攻擊</p>
                <Result text={past?.boss ?? "這晚沒有出刀"} />
              </Stop>
              <Stop time="23:50" dim={!past?.gacha}>
                <p className="font-heading font-bold">自動抽卡</p>
                {past?.gacha ? <Result {...past.gacha} /> : <Result text="這晚沒有抽" />}
              </Stop>
            </Timeline>
          )}

          {history.error && (
            <LoadError
              className="bg-background text-foreground"
              message="之前的紀錄載入失敗。"
              onRetry={history.reload}
            />
          )}
        </div>

        {pastDates.length > 0 && (
          <aside aria-label="最近幾晚" className="hidden lg:grid lg:gap-2 lg:pt-16">
            <h2 className="font-heading text-sm font-bold text-stage-foreground/75">最近幾晚</h2>
            {["today", ...pastDates].map(d => {
              const n = d === "today" ? tonight : nights?.get(d);
              const ms = n?.match ? matchSummary(n.match) : null;
              const on = night === d;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setNight(d)}
                  className={cn(
                    "grid gap-1 rounded-2xl border-2 p-3 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on
                      ? "border-custard bg-custard text-on-custard"
                      : "border-stage-foreground/20 text-stage-foreground/85 hover:border-custard active:bg-stage-foreground/10"
                  )}
                >
                  <span className="font-heading font-bold">
                    {d === "today" ? "今晚" : shortDate(d)}
                  </span>
                  <span className="text-xs opacity-80">
                    {[
                      ms && `配對${ms.chip}`,
                      n?.boss && "出刀",
                      n?.gacha && `抽卡${n.gacha.chip}`,
                      n?.fate ? `代出 ${n.fate}` : "",
                    ]
                      .filter(Boolean)
                      .join("、") || "沒有紀錄"}
                  </span>
                </button>
              );
            })}
          </aside>
        )}
      </div>
    </>
  );
}
