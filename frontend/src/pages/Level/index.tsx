import ArtSlot from "@/components/ArtSlot";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CircleHelpIcon, ListOrderedIcon, SproutIcon } from "lucide-react";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import InfoSheet from "@/components/InfoSheet";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { taipeiToday } from "@/lib/date";
import type {
  GuildSummary,
  PrestigeStatus,
  WeatherToday,
  XpDay,
  XpEvent,
  XpSummary,
} from "@/types/api";
import Cup from "./Cup";
import HeatGrid from "./HeatGrid";
import TodayLines from "./TodayLines";
import Tower from "./Tower";
import { BLESSING_ICONS } from "./meta";

// 說話等級：一頁看完「離下次轉生多遠、試煉怎樣、今天說話還划不划算」。
// 舊的 /prestige、/xp-history、/xp-history/about 三頁合成這一頁，名詞說明改成就地的說明抽屜。

const get = <T,>(url: string, params?: object) => api.get<T>(url, { params }).then(r => r.data);
const daysAgo = (date: string, n: number) => {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

export default function Level() {
  const { loggedIn } = useLiff();
  const [today] = useState(taipeiToday);
  const [now, setNow] = useState(() => Date.now());
  const [help, setHelp] = useState(false);
  const status = useApiData(() => get<PrestigeStatus>("/api/prestige/status"), loggedIn, [
    loggedIn,
  ]);
  const summary = useApiData(() => get<XpSummary>("/api/me/xp-summary"), loggedIn, [loggedIn]);
  const weather = useApiData(() => get<WeatherToday>("/api/me/chat-weather/today"), loggedIn, [
    loggedIn,
  ]);
  const events = useApiData(
    () => get<{ events: XpEvent[] }>("/api/me/xp-events", { from: today, to: today }),
    loggedIn,
    [loggedIn]
  );
  const daily = useApiData(
    () => get<{ days: XpDay[] }>("/api/me/xp-daily", { from: daysAgo(today, 91), to: today }),
    loggedIn,
    [loggedIn]
  );
  // 群組名稱拿不到就顯示 ID 末四碼
  const guilds = useApiData(() => get<GuildSummary[]>("/api/guilds"), loggedIn, [loggedIn]);

  useEffect(() => {
    document.title = "說話等級";
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const s = status.data;

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-stage" />
      <div className="mx-auto grid max-w-5xl gap-5 text-stage-foreground lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="grid gap-4">
          <header className="flex items-start justify-between gap-3">
            <ArtSlot
              name="pageXp"
              dark
              label={false}
              className="size-14 shrink-0 rounded-2xl border-2 border-custard/60"
            />
            <div className="mr-auto">
              <h1 className="font-heading text-2xl font-black text-custard">說話等級</h1>
              {s && (
                <p className="text-sm text-stage-foreground/75">
                  {s.awakened ? "已覺醒" : `已轉生 ${s.prestigeCount} 次`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              {/* 排行榜預設就是說話等級分頁 */}
              <Button
                asChild
                variant="ghost"
                className="min-h-11 text-custard hover:bg-stage-foreground/10 hover:text-custard active:bg-stage-foreground/15"
              >
                <Link to="/rankings">
                  <ListOrderedIcon aria-hidden="true" />
                  排行
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="經驗怎麼算"
                onClick={() => setHelp(true)}
                className="text-custard hover:bg-stage-foreground/10 hover:text-custard active:bg-stage-foreground/15"
              >
                <CircleHelpIcon />
              </Button>
            </div>
          </header>
          {status.loading && <Skeleton className="h-96 rounded-3xl bg-stage-foreground/10" />}
          {status.error && (
            <LoadError
              className="bg-background text-foreground"
              message="轉生資料載入失敗。"
              onRetry={status.reload}
            />
          )}
          {s && <Tower s={s} now={now} onChanged={status.reload} />}
        </div>

        <div className="grid gap-4 lg:pt-14">
          {summary.loading && <Skeleton className="h-52 rounded-3xl bg-stage-foreground/10" />}
          {summary.error && (
            <LoadError
              className="bg-background text-foreground"
              message="今天的經驗載入失敗。"
              onRetry={summary.reload}
            />
          )}
          {summary.data && (
            <Cup t={summary.data.today} weather={weather.data} onWeatherChanged={weather.reload} />
          )}
          {events.loading && <Skeleton className="h-40 rounded-3xl bg-stage-foreground/10" />}
          {events.error && (
            <LoadError
              className="bg-background text-foreground"
              message="今天的紀錄載入失敗。"
              onRetry={events.reload}
            />
          )}
          {events.data && <TodayLines events={events.data.events} guilds={guilds.data ?? []} />}
          {daily.data && <HeatGrid days={daily.data.days} today={today} />}
          {daily.error && (
            <LoadError
              className="bg-background text-foreground"
              message="每日紀錄載入失敗。"
              onRetry={daily.reload}
            />
          )}
        </div>
      </div>
      <Help open={help} onOpenChange={setHelp} s={s} today={summary.data?.today ?? null} />
    </>
  );
}

const COOLDOWN: [string, string][] = [
  ["不到 1 秒", "0"],
  ["1 到 2 秒", "1 成"],
  ["2 到 4 秒", "5 成"],
  ["4 到 6 秒", "8 成"],
  ["6 秒以上", "全算"],
];

function Help({
  open,
  onOpenChange,
  s,
  today,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  s: PrestigeStatus | null;
  today: XpSummary["today"] | null;
}) {
  const owned = new Set(s?.ownedBlessingDetails.map(b => b.id));
  const blessings = s ? [...s.ownedBlessingDetails, ...s.availableBlessings] : [];
  const t1 = (today?.tier1_upper ?? 400).toLocaleString();
  const t2 = (today?.tier2_upper ?? 1000).toLocaleString();
  return (
    <InfoSheet
      open={open}
      onOpenChange={onOpenChange}
      title="經驗怎麼算"
      description="一句話的經驗、冷卻、每日遞減、轉生與祝福"
      className="grid gap-5 text-sm [&_h3]:mb-1.5 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-black"
    >
      <section>
        <h3>一句話的經驗</h3>
        <ol className="grid gap-1.5">
          <li className="rounded-xl bg-muted px-3 py-2">
            <b className="font-heading">原始</b>＝基礎 × 冷卻 × 群組人數加成
          </li>
          <li className="rounded-xl bg-custard/25 px-3 py-2">
            <b className="font-heading">實得</b>＝原始 × 今日遞減 × 試煉 × 永久加成 × 追趕加成
          </li>
        </ol>
        <p className="mt-1.5 text-muted-foreground">
          只有實得算進等級。追趕加成是給最近說得少的人，暫時多一點。
        </p>
      </section>
      <section>
        <h3>冷卻：跟上一句隔多久</h3>
        <table className="w-full text-center tabular-nums">
          <tbody>
            <tr className="text-xs text-muted-foreground">
              {COOLDOWN.map(([gap]) => (
                <th key={gap} scope="col" className="pb-1 font-normal">
                  {gap}
                </th>
              ))}
            </tr>
            <tr className="font-heading font-bold">
              {COOLDOWN.map(([gap, rate]) => (
                <td key={gap} className="border-t-2 border-dashed border-caramel-soft pt-1">
                  {rate}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </section>
      <section>
        <h3>每日遞減：今天的原始經驗累積到</h3>
        <ul className="grid grid-cols-3 gap-1.5 text-center">
          <li className="rounded-xl bg-custard/25 px-2 py-2">
            <span className="block text-xs text-muted-foreground tabular-nums">{t1} 以下</span>
            <b className="font-heading">全算</b>
          </li>
          <li className="rounded-xl bg-custard/15 px-2 py-2">
            <span className="block text-xs text-muted-foreground tabular-nums">到 {t2}</span>
            <b className="font-heading">3 成</b>
          </li>
          <li className="rounded-xl bg-muted px-2 py-2">
            <span className="block text-xs text-muted-foreground tabular-nums">{t2} 以上</span>
            <b className="font-heading">3%</b>
          </li>
        </ul>
        <p className="mt-1.5 text-muted-foreground">台北時間 0 點歸零。</p>
      </section>
      <section>
        <h3>轉生</h3>
        <ol className="grid list-decimal gap-1 pl-5 marker:font-heading marker:font-bold">
          <li>Lv.50 起挑一道試煉，60 天內達標就通過</li>
          <li>升到 Lv.100，選一個祝福轉生，回到 Lv.1</li>
          <li>轉生五次就覺醒；女神石、成就、道具都不會少</li>
        </ol>
      </section>
      {blessings.length > 0 && (
        <section>
          <h3>祝福</h3>
          <ul className="grid gap-2">
            {blessings.map(b => {
              const Icon = BLESSING_ICONS[b.slug] ?? SproutIcon;
              return (
                <li key={b.id} className="flex gap-2.5">
                  <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-currency" />
                  <span>
                    <b className="font-heading">{b.displayName}</b>
                    {owned.has(b.id) && (
                      <span className="ml-1.5 rounded-full bg-custard px-1.5 text-xs font-bold text-on-custard">
                        已擁有
                      </span>
                    )}
                    <span className="block text-muted-foreground">{b.description}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </InfoSheet>
  );
}
