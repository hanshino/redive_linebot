import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Medal } from "lucide-react";
import ArtSlot from "@/components/ArtSlot";
import ConfirmDialog from "@/components/ConfirmDialog";
import InfoSheet from "@/components/InfoSheet";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { taipeiToday } from "@/lib/date";
import { errorText } from "@/lib/errors";
import type { SigninMonth, TodayPayload } from "@/types/api";
import Counter from "./Counter";
import Miyako, { type MiyakoMood } from "./Miyako";
import StampCalendar, { StampStrip } from "./StampCalendar";
import Ticket from "./Ticket";
import { buildItems, isNear, taipeiHour } from "./ticketItems";

const fetchToday = () => api.get<TodayPayload>("/api/me/today").then(r => r.data);

// 首頁＝今日儀表板：焦糖櫃檯（我）上放一張本日點單。
// 深焦糖底用固定在視窗後面的一層鋪滿，不用 100vw 撐版（會造成橫向捲動）。
function Counterfront({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="text-stage-foreground">{children}</div>
    </>
  );
}

function Guest({ login }: { login: () => void }) {
  return (
    <Counterfront>
      <div className="mx-auto grid max-w-md gap-5 py-6 text-center">
        <ArtSlot name="shopkeeper" dark className="mx-auto w-40 rounded-3xl" />
        <h1 className="font-heading text-2xl font-black text-custard">歡迎光臨布丁屋</h1>
        <p className="text-stage-foreground/80">
          登入後，這裡會印出你今天的點單：簽到、出刀、下注，一張看完。
        </p>
        <Button size="lg" onClick={login} className="mx-auto">
          用 LINE 登入
        </Button>
        <Link to="/games" className="text-sm text-custard underline-offset-4 hover:underline">
          先逛逛遊戲
        </Link>
      </div>
    </Counterfront>
  );
}

export default function Home() {
  const { loggedIn, login, profile } = useLiff();
  const today = useApiData(fetchToday, loggedIn, [loggedIn]);
  // 本地蓋掉的部分只對「抓下來的那一份」有效；重抓後以伺服器為準
  const [makeup, setMakeup] = useState<{ base: TodayPayload; data: SigninMonth } | null>(null);
  const [protectedOn, setProtectedOn] = useState<TodayPayload | null>(null);
  const [tick, setTick] = useState(() => Date.now());
  const [params, setParams] = useSearchParams();
  const [protectOpen, setProtectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [protectError, setProtectError] = useState<string | null>(null);

  useEffect(() => {
    document.title = "布丁機器人";
  }, []);

  // 每 15 秒重算一次點單：倒數到期、22 點進深夜模式、跨日重抓
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  const raw = today.data;
  const { reload } = today;
  // 跨日只重抓一次：手機時鐘不準或伺服器還回舊日期時，不能一直重抓
  const reloadedFor = useRef<string | null>(null);
  useEffect(() => {
    const now = taipeiToday();
    if (raw && now !== raw.date && reloadedFor.current !== now) {
      reloadedFor.current = now;
      reload();
    }
  }, [raw, tick, reload]);

  const t = useMemo(() => {
    if (!raw) return null;
    let next = raw;
    if (makeup?.base === raw) {
      next = {
        ...next,
        signin: makeup.data,
        me: next.me && { ...next.me, godStones: makeup.data.godStoneBalance },
      };
    }
    if (protectedOn === raw && next.weather) {
      const price = next.weather.protection.price ?? 0;
      next = {
        ...next,
        weather: { ...next.weather, protection: { ...next.weather.protection, purchased: true } },
        me: next.me && { ...next.me, godStones: next.me.godStones - price },
      };
    }
    return next;
  }, [raw, makeup, protectedOn]);
  const s = t?.signin ?? null;
  const items = useMemo(() => (t ? buildItems(t, new Date(tick)) : []), [t, tick]);

  if (!loggedIn) return <Guest login={login} />;

  const stampsOpen = params.get("stamps") === "1";
  const setStamps = (open: boolean) =>
    setParams(
      p => {
        if (open) p.set("stamps", "1");
        else p.delete("stamps");
        return p;
      },
      { replace: true }
    );

  if (!t) {
    return (
      <Counterfront>
        {today.error ? (
          <div className="mx-auto max-w-md rounded-2xl bg-background text-foreground">
            <LoadError
              message="載入今天的點單失敗，請檢查網路後再試一次。"
              onRetry={today.reload}
            />
          </div>
        ) : (
          <div className="mx-auto grid max-w-md gap-4" aria-busy="true">
            <Skeleton className="h-24 rounded-2xl bg-stage-foreground/10" />
            <Skeleton className="h-[480px] rounded-sm bg-stage-foreground/10" />
          </div>
        )}
      </Counterfront>
    );
  }

  const name = profile?.displayName ?? "冒險者";
  const near = t.nearAchievements.filter(isNear);
  const w = t.weather;
  const hour = taipeiHour(new Date(tick));
  const allDone = t.signin != null && !items.some(i => i.tone === "todo" && !i.optional);
  const mood: MiyakoMood = allDone ? "done" : hour >= 23 || hour < 6 ? "night" : "busy";

  const purchase = async () => {
    setBusy(true);
    setProtectError(null);
    try {
      await api.post("/api/me/chat-weather/protection/purchase");
      setProtectOpen(false);
      toast.success("已買好今天的天氣防護");
      // 不重抓：重抓會讓整張點單回到骨架再重印一次
      setProtectedOn(raw);
    } catch (err) {
      setProtectError(errorText(err, {}, "購買失敗，請稍後再試。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Counterfront>
      <h1 className="sr-only">今天的布丁屋</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,440px)_300px] lg:justify-center lg:gap-8">
        <div className="grid gap-4">
          {t.me && <Counter me={t.me} name={name} pictureUrl={profile?.pictureUrl} now={t.now} />}
          <Miyako
            mood={mood}
            className="order-last h-32 [--miyako-size:7.5rem] lg:order-none lg:h-60 lg:[--miyako-size:12.5rem]"
          />
          {t.xp && (
            <section className="hidden rounded-2xl border border-custard/25 bg-stage-foreground/5 p-4 lg:block">
              <h2 className="font-heading font-black text-custard">今日經驗</h2>
              <p className="font-heading text-3xl font-black tabular-nums">
                {t.xp.rawExp.toLocaleString()}{" "}
                <small className="text-sm text-stage-foreground/70">XP</small>
              </p>
              <p className="mt-1 text-xs text-stage-foreground/70">
                今天說了 {t.xp.msgCount.toLocaleString()} 句，
                {t.xp.tier < 3
                  ? `再 ${((t.xp.tier === 1 ? t.xp.tier1Upper : t.xp.tier2Upper) - t.xp.rawExp).toLocaleString()} XP 進下一階`
                  : "已進入最後一階"}
              </p>
              <Link
                to="/prestige"
                className="mt-2 inline-block text-xs text-custard underline-offset-4 hover:underline"
              >
                說話等級
              </Link>
            </section>
          )}
        </div>

        <div className="mt-2 lg:mt-3">
          <Ticket
            date={t.date}
            items={items}
            xp={t.xp}
            earned={t.earned}
            tomorrow={t.tomorrow}
            canComplete={t.signin != null}
            onProtect={() => {
              setProtectError(null);
              setProtectOpen(true);
            }}
            onStamps={() => setStamps(true)}
            stub={
              s && (
                <>
                  <div className="lg:hidden">
                    <StampStrip d={s} onOpen={() => setStamps(true)} />
                  </div>
                  <div aria-hidden="true" className="hidden h-4 lg:block" />
                </>
              )
            }
          />
        </div>

        <div className="hidden gap-4 lg:grid">
          {s && (
            <section className="rounded-2xl bg-card p-4 text-card-foreground">
              <h2 className="mb-2 flex items-baseline justify-between font-heading font-black">
                {Number(s.month.slice(5, 7))} 月集點卡
                <span className="font-sans text-xs font-normal text-muted-foreground">
                  連續 {s.stats.streak} 天
                </span>
              </h2>
              <StampCalendar d={s} onChange={data => raw && setMakeup({ base: raw, data })} />
            </section>
          )}
          {near.length > 0 && (
            <section className="rounded-2xl border border-custard/25 bg-stage-foreground/5 p-4">
              <h2 className="mb-2 font-heading font-black text-custard">快解鎖的成就</h2>
              <ul className="grid gap-3">
                {near.map(a => (
                  <li key={a.key}>
                    <Link
                      to="/bag?tab=achievements"
                      className="flex items-center gap-3 hover:text-custard"
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-stage-foreground/10 text-xl"
                      >
                        {a.icon ?? <Medal className="size-5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm">{a.name}</span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-stage-foreground/15">
                          <span
                            className="block h-full bg-custard"
                            style={{ width: `${Math.min(100, (a.current / a.target) * 100)}%` }}
                          />
                        </span>
                        <span className="text-xs text-stage-foreground/65">
                          還差 {(a.target - a.current).toLocaleString()}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {s && (
        <InfoSheet
          open={stampsOpen}
          onOpenChange={setStamps}
          title={`${Number(s.month.slice(5, 7))} 月集點卡`}
          description="這個月的簽到月曆與補簽"
        >
          <p className="mb-3 text-sm text-muted-foreground">
            簽到請到群組輸入 #抽，已連續 {s.stats.streak} 天
          </p>
          <StampCalendar d={s} onChange={data => raw && setMakeup({ base: raw, data })} />
        </InfoSheet>
      )}

      {w && (
        <ConfirmDialog
          open={protectOpen}
          onOpenChange={setProtectOpen}
          title={`買今天的天氣防護？`}
          description={`${w.name}${w.summary ? `：${w.summary}` : ""}。防護到今天結束。`}
          confirmText={w.protection.price != null ? `花 ◆${w.protection.price} 購買` : "購買"}
          onConfirm={purchase}
          busy={busy}
          error={protectError}
        />
      )}
    </Counterfront>
  );
}
