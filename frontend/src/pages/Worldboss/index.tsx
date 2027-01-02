import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import ArtSlot from "@/components/ArtSlot";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import { track } from "@/lib/analytics";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { signedStones, stones } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RaidOutcome, RaidPlayerDay, RaidState, RaidToday } from "@/types/api";
import { EMPTY, fighterOf, STRIKE_ERRORS, whole, type Slots } from "./meta";
import OrderTicket from "./OrderTicket";
import Picker from "./Picker";
import Ranking from "./Ranking";
import { recommend } from "./raidRules";
import StrikeShow from "./StrikeShow";

// 世界王：每天三刀。夜藍舞台上是王與今日點單，排隊在奶油紙面的選角畫面。
const DAILY_STRIKES = 3;
const REFRESH_MS = 30_000;
// 這些錯誤代表畫面已經過期：關掉選角、重新讀取
const STALE = new Set(["RAID_DAY_CHANGED", "RAID_CLOSED", "NO_STRIKES_LEFT"]);

const monthDay = (date: string) => date.slice(5).split("-").map(Number).join("/");

function useRaid(enabled: boolean) {
  const [data, setData] = useState<RaidState | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const load = () =>
      api
        .get<RaidState>("/api/raid")
        .then(res => {
          if (!alive) return;
          setData(res.data);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    void load();
    const id = setInterval(() => document.hidden || void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [enabled, version]);
  return { data, failed, version, refresh: () => setVersion(v => v + 1) };
}

export default function Worldboss() {
  const { loggedIn, login } = useLiff();
  const { data, failed, version, refresh } = useRaid(loggedIn);
  useEffect(() => {
    document.title = "世界王";
  }, []);

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto max-w-xl text-stage-foreground lg:max-w-5xl">
        {!loggedIn && (
          <Closed title="世界王" text="每天一題，排三隊角色出三刀。">
            <Button size="lg" onClick={login}>
              登入出刀
            </Button>
          </Closed>
        )}
        {loggedIn && !data && failed && (
          <LoadError onRetry={refresh} className="bg-card text-card-foreground" />
        )}
        {loggedIn && !data && !failed && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Skeleton className="h-96 rounded-[20px] bg-stage-foreground/10" />
            <Skeleton className="h-72 rounded-[20px] bg-stage-foreground/10" />
          </div>
        )}
        {loggedIn && data?.reward && <Reward {...data.reward} />}
        {loggedIn && data?.today && data.me && (
          // 換日後題目與角色都不同，整個重來
          <Battle
            key={data.today.date}
            today={data.today}
            me={data.me}
            version={version}
            refresh={refresh}
          />
        )}
        {loggedIn && data && !data.today && (
          <div className={cn("grid gap-8", data.latest && "lg:grid-cols-2 lg:items-start")}>
            {data.upcoming ? (
              <Closed
                title={data.upcoming.name}
                text={`${monthDay(data.upcoming.startDate)} 開打，大王是${data.upcoming.bossName}`}
                note={data.upcoming.announcement}
              />
            ) : (
              <Closed title="世界王休息中" text="下一期開打前 3 天會在這裡預告。" />
            )}
            {data.latest && <Ranking live={false} version={version} />}
          </div>
        )}
      </div>
    </>
  );
}

/** 昨天的獎勵已經自動入帳，這裡只是告知 */
function Reward({ bossName, kills, amount }: NonNullable<RaidState["reward"]>) {
  return (
    <p className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-custard/15 px-3.5 py-2.5">
      <span>{kills > 0 ? `昨天討伐${bossName} ${kills} 次` : `昨天沒打倒${bossName}，參加獎`}</span>
      <span className="shrink-0 font-heading text-lg font-black text-custard tabular-nums">
        {signedStones(amount)}
      </span>
    </p>
  );
}

function Closed({
  title,
  text,
  note,
  children,
}: {
  title: string;
  text: string;
  note?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <section className="grid justify-items-center gap-3 py-4 text-center">
      <BossArt className="h-60 w-full max-w-lg lg:h-80" />
      <h1 className="font-heading text-2xl font-black text-custard">{title}</h1>
      <p>{text}</p>
      {note && <p className="text-sm whitespace-pre-line text-stage-foreground/75">{note}</p>}
      {children}
    </section>
  );
}

function BossArt({ image, className }: { image?: string | null; className: string }) {
  const cls = `${className} object-[50%_25%] object-cover [mask-image:radial-gradient(ellipse_47%_50%_at_50%_50%,#000_60%,transparent_100%)]`;
  return image ? (
    <img src={image} alt="" className={cls} />
  ) : (
    <ArtSlot name="worldboss" dark fluid label={false} className={cls} />
  );
}

function Battle({
  today,
  me,
  version,
  refresh,
}: {
  today: RaidToday;
  me: RaidPlayerDay;
  version: number;
  refresh: () => void;
}) {
  const { puzzle, boss, event } = today;
  const [plans, setPlans] = useState<Slots[]>([EMPTY, EMPTY, EMPTY]);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<RaidOutcome | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const suggested = useRef("");
  const ticket = useRef<HTMLDivElement>(null);

  const roster = useMemo(() => new Map(me.roster.map(entry => [entry.unitId, entry])), [me.roster]);
  // 剛出的刀在重新讀取完成前，先用出刀結果補上
  const [made, setMade] = useState<RaidPlayerDay["strikes"]>([]);
  const strikes = useMemo(
    () => [
      ...me.strikes,
      ...made.filter(s => !me.strikes.some(known => known.strikeNo === s.strikeNo)),
    ],
    [me.strikes, made]
  );
  const used = useMemo(() => new Set(strikes.flatMap(s => s.unitIds)), [strikes]);
  const strikeNo = Math.min(DAILY_STRIKES, strikes.length + 1);
  // 排好之後才被用掉的角色（例如在另一支手機出了刀）要讓出位子
  const open = plans.map((plan, n) =>
    n < strikes.length ? plan : plan.map(id => (id !== null && used.has(id) ? null : id))
  );

  const fill = () => {
    const first = strikes.length;
    const teams = recommend(
      me.roster.filter(entry => !used.has(entry.unitId)).map(fighterOf),
      puzzle,
      DAILY_STRIKES - first
    );
    if (!teams) return;
    const next = plans.map((plan, n) =>
      n < first ? plan : teams[n - first].map(({ character }) => character.unitId)
    );
    suggested.current = JSON.stringify(next);
    setPlans(next);
  };

  const fire = async () => {
    const team = open[strikeNo - 1];
    setSending(true);
    try {
      const { data } = await api.post<RaidOutcome>("/api/raid/strikes", {
        date: today.date,
        unitIds: team,
      });
      const advice: Slots[] = suggested.current ? JSON.parse(suggested.current) : [];
      track("raid_strike", {
        no: data.strikeNo,
        how: JSON.stringify(advice[strikeNo - 1]) === JSON.stringify(team) ? "recommend" : "manual",
        blocked: data.blocked,
      });
      setMade(list => [
        ...list,
        {
          strikeNo: data.strikeNo,
          damage: data.damage,
          points: data.points,
          unitIds: data.hits.map(hit => hit.unitId),
        },
      ]);
      setOutcome(data);
      setPicking(false);
    } catch (err) {
      const code = apiError(err).message ?? "";
      toast.error(STRIKE_ERRORS[code] ?? "沒收到結果，看看這一刀有沒有蓋章再出。");
      // 逾時的那一刀可能其實已經算了：關掉選角，才不會再按一次就多出一刀
      if (STALE.has(code) || !STRIKE_ERRORS[code]) setPicking(false);
      refresh();
    } finally {
      setSending(false);
    }
  };

  const stamp = () => {
    if (!outcome) return;
    setFresh(outcome.strikeNo);
    setOutcome(null);
    refresh();
    ticket.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-10">
      <div>
        <header className="flex items-baseline justify-between gap-3">
          <h1 className="font-heading text-2xl font-black text-custard md:text-3xl">
            {event.name}
          </h1>
          <span className="shrink-0 text-sm text-stage-foreground/75">
            {boss.isFinal ? "決戰" : "前哨戰"} 第 {today.dayNo} 天
          </span>
        </header>
        <BossArt
          image={today.bossImage}
          className="-mt-3 h-60 w-full lg:h-80 [@media(max-height:760px)]:h-42"
        />
        <div className="relative -mt-6">
          <p className="mb-1 flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-heading text-xl font-black">{today.bossName}</span>
              {boss.kills > 0 && (
                <span className="shrink-0 rounded-full bg-custard px-2 text-sm font-bold text-on-custard">
                  已討伐 {boss.kills} 次
                </span>
              )}
            </span>
            <span className="shrink-0 text-sm text-stage-foreground/85 tabular-nums">
              {whole(boss.remainingHp)} / {whole(boss.maxHp)}
            </span>
          </p>
          <div
            role="progressbar"
            aria-label="王的血量"
            aria-valuenow={Math.round((boss.remainingHp / boss.maxHp) * 100)}
            className="h-4 overflow-hidden rounded-full border-2 border-stage-foreground bg-black/25"
          >
            <div
              className="h-full origin-left bg-cherry transition-transform duration-900"
              style={{ transform: `scaleX(${boss.remainingHp / boss.maxHp})` }}
            />
          </div>
          {/* 部署途中新頁面可能先遇到還沒更新的 API，這兩個欄位會缺 */}
          {boss.reward !== undefined && (
            <p className="mt-1.5 text-sm text-stage-foreground/85 tabular-nums">
              出刀獎勵 <b className="text-custard">{stones(boss.reward)}</b>
              {boss.nextReward != null && `，再討伐 1 次變 ${stones(boss.nextReward)}`}
            </p>
          )}
        </div>
        <div ref={ticket} className="mt-7">
          <OrderTicket
            today={today}
            me={{
              ...me,
              strikes: outcome ? strikes.filter(s => s.strikeNo < outcome.strikeNo) : strikes,
            }}
            fresh={fresh}
            onPlan={() => setPicking(true)}
            onRecommend={() => {
              fill();
              setPicking(true);
            }}
          />
        </div>
      </div>
      <Ranking live version={version} />
      {picking && (
        <Picker
          open
          strikeNo={strikeNo}
          puzzle={puzzle}
          roster={roster}
          used={used}
          plans={open}
          sending={sending}
          onChange={setPlans}
          onRecommend={fill}
          onStrike={() => void fire()}
          onClose={() => setPicking(false)}
        />
      )}
      {outcome && (
        <StrikeShow
          outcome={outcome}
          puzzle={puzzle}
          roster={roster}
          bossName={today.bossName}
          bossImage={today.bossImage}
          onStamp={stamp}
        />
      )}
    </div>
  );
}
