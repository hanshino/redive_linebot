import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import useLiff from "@/context/useLiff";
import { canSee, hubs, type HubKey } from "@/nav";
import ArtSlot from "@/components/ArtSlot";
import type { ArtName } from "@/art";
import api from "@/lib/api";
import { stones } from "@/lib/format";
import type { JankenBounty, RaceDetail, WorldBossStatus } from "@/types/api";

type SectionHub = Exclude<HubKey, "home" | "rankings">;
const HUB_ART: Record<SectionHub, ArtName> = {
  games: "hubGames",
  me: "hubMe",
  trading: "hubTrading",
  community: "hubCommunity",
};

const get = <T,>(url: string) => api.get<T>(url, { skipForbiddenRedirect: true }).then(r => r.data);

// 遊戲大廳：每個遊戲底下一行「全服現在怎樣」，抓不到就不顯示
function useGamesLive(enabled: boolean, loggedIn: boolean) {
  const [live, setLive] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const put = (path: string, text: string | null) =>
      alive && text && setLive(l => ({ ...l, [path]: text }));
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
      get<WorldBossStatus>("/api/world-boss/status")
        .then(s =>
          // ended：已過結束時間、還在結算，不是休季
          put(
            "/worldboss",
            !s
              ? "現在休季中"
              : s.ended
                ? `${s.season.name}結算中`
                : `${s.season.name}，第 ${s.cycleNo} 輪`
          )
        )
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, loggedIn]);
  return live;
}

// 入口頁：手機點底部分頁進來，看到這一類的所有功能。
export default function HubPage({ hubKey }: { hubKey: SectionHub }) {
  const { loggedIn, login } = useLiff();
  const hub = hubs.find(h => h.key === hubKey)!;
  const visible = hub.items.filter(i => canSee(i, { loggedIn }));
  const hidden = hub.items.length - visible.length;
  const live = useGamesLive(hubKey === "games", loggedIn);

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
              <item.icon className="size-6 text-currency" aria-hidden="true" />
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
