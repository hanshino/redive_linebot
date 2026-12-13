import { useEffect } from "react";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import type { PrestigeStatus, SigninMonth, WorldBossMe } from "@/types/api";
import { Reveal, RevealItem } from "@/components/Reveal";
import Hero from "./Hero";
import PlayerStrip from "./PlayerStrip";
import StampCard from "./StampCard";
import OrderSlip from "./OrderSlip";
import MenuBoard from "./MenuBoard";
import AnnouncementBoard from "./AnnouncementBoard";

const fetchSignins = () => api.get<SigninMonth>("/api/me/signins").then(r => r.data);
const fetchPrestige = () => api.get<PrestigeStatus>("/api/prestige/status").then(r => r.data);
const fetchBoss = () => api.get<WorldBossMe>("/api/world-boss/me").then(r => r.data);

// 布丁屋首頁：店面主視覺（玩家卡壓在下緣）→ 本月集點卡 → 今日點單 → 菜單 → 店內公告。
// 桌機主視覺橫跨兩欄；左欄集點卡（sticky），右欄點單、菜單、公告。
export default function Home() {
  const { loggedIn, login, profile } = useLiff();
  const signins = useApiData(fetchSignins, loggedIn, [loggedIn]);
  const prestige = useApiData(fetchPrestige, loggedIn, [loggedIn]);
  const boss = useApiData(fetchBoss, loggedIn, [loggedIn]);

  useEffect(() => {
    document.title = "布丁機器人";
  }, []);

  return (
    <Reveal className="grid gap-4 md:gap-6">
      <RevealItem>
        <Hero>
          <div className="relative -mt-10 px-3 md:absolute md:bottom-4 md:left-4 md:mt-0 md:w-auto md:min-w-[400px] md:px-0">
            <PlayerStrip
              loggedIn={loggedIn}
              login={login}
              profile={profile}
              prestige={prestige}
              signins={signins}
            />
          </div>
        </Hero>
      </RevealItem>
      <div
        className={
          loggedIn
            ? "grid items-start gap-4 md:grid-cols-[380px_minmax(0,1fr)] md:gap-6"
            : "grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_380px] md:gap-6"
        }
      >
        {loggedIn && (
          <RevealItem className="md:sticky md:top-24">
            <StampCard signins={signins} />
          </RevealItem>
        )}
        <div className={loggedIn ? "grid gap-4 md:gap-6" : "contents"}>
          {loggedIn && (
            <RevealItem>
              <OrderSlip signins={signins} boss={boss} />
            </RevealItem>
          )}
          <RevealItem>
            <MenuBoard />
          </RevealItem>
          <RevealItem>
            <AnnouncementBoard />
          </RevealItem>
        </div>
      </div>
    </Reveal>
  );
}
