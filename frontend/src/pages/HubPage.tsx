import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import useLiff from "@/context/useLiff";
import { canSee, hubs, type HubKey } from "@/nav";
import ArtSlot from "@/components/ArtSlot";
import type { ArtName } from "@/art";
import api from "@/lib/api";
import { stones } from "@/lib/format";
import type {
  AutoPreference,
  GuildSummary,
  JankenBounty,
  MarketSummary,
  RaceDetail,
  TodayPayload,
  RaidState,
} from "@/types/api";

type SectionHub = Exclude<HubKey, "home" | "rankings">;
const HUB_ART: Record<SectionHub, ArtName> = {
  games: "hubGames",
  me: "hubMe",
  trading: "hubTrading",
  community: "hubCommunity",
};

// 列表結尾站一隻宮子，入口頁下半部才不會整片空白
const HUB_MIYAKO: Record<SectionHub, ArtName> = {
  games: "miyakoCheer",
  me: "miyakoStamp",
  trading: "miyakoCarry",
  community: "miyakoWave",
};

// 遊戲大廳每一列放遊戲插圖；其他入口用同尺寸的圖示格，列表節奏一致
const ITEM_ART: Record<string, ArtName> = {
  "/janken": "janken",
  "/worldboss": "worldboss",
  "/race": "race",
};

const get = <T,>(url: string) => api.get<T>(url, { skipForbiddenRedirect: true }).then(r => r.data);

// 每一列底下一行現況（遊戲看全服、其他看自己），抓不到就不顯示
function useHubLive(hubKey: SectionHub, loggedIn: boolean) {
  const [live, setLive] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    const put = (path: string, text: string | null | undefined) =>
      alive && text && setLive(l => ({ ...l, [path]: text }));
    if (hubKey === "trading") {
      get<MarketSummary>("/api/public-market/summary")
        .then(s => {
          put("/trade/market", s.totalOpenCount ? `${s.totalOpenCount} 張掛單` : null);
          if (loggedIn) put("/trade/my-listings", `${s.myOpenCount} / ${s.maxOpen} 張`);
        })
        .catch(() => {});
    }
    if (!loggedIn && hubKey !== "games") return;
    if (hubKey === "me") {
      get<TodayPayload>("/api/me/today")
        .then(t => {
          put("/?stamps=1", `本月 ${t.signin?.entries.length ?? 0} 天`);
          if (t.me) put("/stones", stones(t.me.godStones));
          if (t.me)
            put(
              "/prestige",
              `Lv.${t.me!.level}${t.me!.prestigeCount ? `，轉生 ${t.me!.prestigeCount} 次` : ""}`
            );
        })
        .catch(() => {});
      get<AutoPreference>("/api/auto-preference")
        .then(p => {
          const on = [p.auto_daily_gacha, p.auto_janken_fate, p.auto_world_boss].filter(
            Boolean
          ).length;
          put("/auto/settings", on ? `開了 ${on} 項` : "都還沒開");
        })
        .catch(() => {});
    }
    if (hubKey === "community") {
      get<GuildSummary[]>("/api/guilds")
        .then(g => put("/groups", g.length ? `${g.length} 個群組` : null))
        .catch(() => {});
    }
    if (hubKey !== "games") return () => void (alive = false);
    get<JankenBounty[]>("/api/janken/bounties")
      .then(b =>
        put(
          "/janken",
          b.length
            ? `${b.length} 人身上有懸賞，最高 ${stones(Math.max(...b.map(x => x.bounty)))}`
            : null
        )
      )
      .catch(() => {});
    get<RaceDetail | { race: null }>("/api/race/current")
      .then(d => {
        const r = d.race;
        if (!r) return;
        put(
          "/race",
          {
            betting:
              r.betting_end_at && Date.parse(r.betting_end_at) <= Date.now()
                ? `第 ${r.id} 屆準備起跑`
                : `第 ${r.id} 屆下注中`,
            running: `第 ${r.id} 屆比賽中`,
            finished: `第 ${r.id} 屆已結束`,
          }[r.status]
        );
      })
      .catch(() => {});
    if (loggedIn)
      get<RaidState>("/api/raid")
        .then(({ today, me, upcoming }) => {
          const left = 3 - (me?.strikes.length ?? 0);
          put(
            "/worldboss",
            today
              ? `${today.bossName}，${left > 0 ? `今天還有 ${left} 刀` : "今天出完了"}`
              : upcoming
                ? `${upcoming.name}即將開打`
                : "現在休息中"
          );
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hubKey, loggedIn]);
  return live;
}

// 入口頁：手機點底部分頁進來，看到這一類的所有功能。
export default function HubPage({ hubKey }: { hubKey: SectionHub }) {
  const { loggedIn, login } = useLiff();
  const hub = hubs.find(h => h.key === hubKey)!;
  const visible = hub.items.filter(i => canSee(i, { loggedIn }));
  const hidden = hub.items.length - visible.length;
  const live = useHubLive(hubKey, loggedIn);

  return (
    <section aria-labelledby="hub-heading" className="mx-auto max-w-2xl">
      <div className="relative mb-4 overflow-hidden rounded-[20px] border-2 border-caramel">
        <ArtSlot name={HUB_ART[hubKey]} className="w-full border-0" />
        <h1
          id="hub-heading"
          className="absolute bottom-3 left-3 rounded-full bg-custard px-4 py-1 text-2xl font-black text-on-custard"
        >
          {hub.label}
        </h1>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {visible.map(item => (
          <li key={item.path}>
            <Link
              to={item.path}
              className="flex min-h-16 items-center gap-3 rounded-[18px] border-2 border-caramel bg-card px-4 transition-colors hover:bg-slot active:scale-[0.99]"
            >
              {ITEM_ART[item.path] ? (
                <ArtSlot
                  name={ITEM_ART[item.path]}
                  label={false}
                  className="my-2 size-12 shrink-0 rounded-xl"
                />
              ) : (
                <span className="my-2 grid size-12 shrink-0 place-items-center rounded-xl bg-slot">
                  <item.icon className="size-6 text-currency" aria-hidden="true" />
                </span>
              )}
              <span className="grid flex-1 py-2">
                <span className="font-heading text-base font-bold">{item.label}</span>
                {live[item.path] && (
                  <span className="text-sm text-muted-foreground">{live[item.path]}</span>
                )}
              </span>
              <ChevronRightIcon className="size-5 opacity-50" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <ArtSlot
        name={HUB_MIYAKO[hubKey]}
        label={false}
        className="mx-auto mt-6 h-36 w-auto border-0 bg-transparent object-contain motion-safe:animate-[ghost-bob_3.2s_ease-in-out_infinite]"
      />
      {!loggedIn && hidden > 0 && (
        <button
          onClick={login}
          className="mt-4 w-full rounded-[18px] border-2 border-dashed border-caramel bg-slot px-4 py-3 text-left font-heading font-bold"
        >
          登入後還有 {hidden} 項功能
        </button>
      )}
    </section>
  );
}
