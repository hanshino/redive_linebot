import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router";
import AppShell from "@/layouts/AppShell";
import LiffLayout from "@/layouts/LiffLayout";
import RequireAdmin from "@/components/RequireAdmin";
import RequireSponsorshipOwner from "@/components/RequireSponsorshipOwner";
import Home from "@/pages/Home";
import HubPage from "@/pages/HubPage";
import RequireLogin from "@/components/RequireLogin";

// 首頁與入口頁直接打包；其他頁面按需載入，LIFF 首次開啟只下載看得到的那一頁
const Achievements = lazy(() => import("@/pages/Achievements"));
const Collection = lazy(() => import("@/pages/Collection"));
const Level = lazy(() => import("@/pages/Level"));
const Stones = lazy(() => import("@/pages/Stones"));
const Auto = lazy(() => import("@/pages/Auto"));
const Janken = lazy(() => import("@/pages/Janken"));
const Manual = lazy(() => import("@/pages/Manual"));
const Rankings = lazy(() => import("@/pages/Rankings"));
const Race = lazy(() => import("@/pages/Race"));
const Worldboss = lazy(() => import("@/pages/Worldboss"));
const About = lazy(() => import("@/pages/About"));
const SponsorshipLedger = lazy(() => import("@/pages/Sponsorship"));
const SponsorshipNew = lazy(() => import("@/pages/Sponsorship/New"));
const SponsorshipPlayer = lazy(() => import("@/pages/Sponsorship/Player"));
const SponsorshipRecord = lazy(() => import("@/pages/Sponsorship/Record"));
const Trade = lazy(() => import("@/pages/Trade"));
const AdminLayout = lazy(() => import("@/pages/Admin/Layout"));
const AdminGacha = lazy(() => import("@/pages/Admin/Gacha"));
const AdminGlobalOrders = lazy(() => import("@/pages/Admin/GlobalOrders"));
const AdminMessages = lazy(() => import("@/pages/Admin/Messages"));
const AdminCoupons = lazy(() => import("@/pages/Admin/Coupons"));
const AdminWorldboss = lazy(() => import("@/pages/Admin/Worldboss"));
const Groups = lazy(() => import("@/pages/Group"));
const GroupRoom = lazy(() => import("@/pages/Group/Room"));
const SourceOrders = lazy(() => import("@/pages/Group/SourceOrders"));
const Topics = lazy(() => import("@/pages/Topics"));
const Recap = lazy(() => import("@/pages/Recap"));

// 舊網址併進收藏頁：查詢參數（Flex 卡的 ?exchangeId=）要帶過去
function ToCollection({ tab }: { tab?: string }) {
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  if (tab) q.set("tab", tab);
  const s = q.toString();
  return <Navigate to={`/bag${s ? `?${s}` : ""}`} replace />;
}

// 交易所只剩一頁：掛賣／收購／單張掛單改成抽屜，用查詢參數打開（Bot 卡片的 ?characterId= 等照帶）
function ToTrade({ post }: { post?: "sell" | "buy" }) {
  const { search } = useLocation();
  const { id } = useParams();
  const q = new URLSearchParams(search);
  if (post) q.set("post", post);
  if (id) q.set("listing", id);
  const s = q.toString();
  return <Navigate to={`/trade/market${s ? `?${s}` : ""}`} replace />;
}

// 帶 ?userId= 是看別人的成就，留在獨立頁；看自己的就去收藏頁
function AchievementsRoute() {
  const [params] = useSearchParams();
  return params.get("userId") ? <Achievements /> : <ToCollection tab="achievements" />;
}

// 下注併進賽場頁：跑道就是下注鈕
function ToRace() {
  const { search } = useLocation();
  return <Navigate to={`/race${search}`} replace />;
}

// 戰隊面板已淘汰（沒有入口、指令後端也不認），網址裡沒有群組：導回我的群組
function ToGroups() {
  const { search } = useLocation();
  return <Navigate to={`/groups${search}`} replace />;
}

// 每個 v1 網址都要留著：Flex 卡與 LIFF 深連結指向它們（合併的頁面用 Navigate 轉過去，query 照帶）。
// 清單與進度：docs/plans/frontend-v2.md
export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/liff/:size/*" element={<LiffLayout />} />
          {/* 年度回顧是全螢幕的限時動態，不套外框與底部分頁 */}
          <Route path="recap" element={<Recap />} />
          <Route element={<AppShell />}>
            <Route index element={<Home />} />
            <Route path="games" element={<HubPage hubKey="games" />} />
            <Route path="me" element={<HubPage hubKey="me" />} />
            <Route path="trading" element={<HubPage hubKey="trading" />} />
            <Route path="community" element={<HubPage hubKey="community" />} />

            {/* ?tab=level|gacha|godStone|achievement|support 直接打開該榜 */}
            <Route path="rankings" element={<Rankings />} />
            <Route path="janken" element={<Janken />} />
            <Route path="worldboss" element={<Worldboss />} />
            {/* 單屆結果是賽場頁上的抽屜，/race 與 /race/:raceId 共用同一個元件 */}
            <Route path="race/bet" element={<ToRace />} />
            <Route path="race/:raceId?" element={<Race />} />
            <Route path="gacha/exchange" element={<ToCollection />} />
            {/* 裝備沒有取得途徑，先不做頁面；舊連結導到收藏 */}
            <Route path="equipment" element={<Navigate to="/bag" replace />} />
            <Route path="groups" element={<Groups />} />
            {/* 一個群組一頁：record（發言）／topics／orders／config／battle 是分頁，舊網址就是分頁本身 */}
            <Route path="group/:groupId/:section?" element={<GroupRoom />} />
            <Route path="panel/manual" element={<Manual />} />
            <Route path="panel/group/battle/control" element={<ToGroups />} />
            <Route path="panel/group/battle/:week?/:boss?" element={<ToGroups />} />
            {/* 群組的指令導到群組頁的「指令」分頁；1 對 1 的留在這頁 */}
            <Route path="source/:sourceId/customer/orders" element={<SourceOrders />} />
            <Route path="achievements" element={<AchievementsRoute />} />
            <Route path="xp-history/*" element={<Navigate to="/prestige" replace />} />
            <Route path="topics" element={<Topics />} />
            <Route path="about" element={<About />} />
            {/* 簽到月曆併進首頁的集點聯；Bot 卡片的舊連結導到首頁並打開月曆 */}
            <Route path="signin" element={<Navigate to="/?stamps=1" replace />} />
            <Route element={<RequireLogin />}>
              <Route path="bag" element={<Collection />} />
              <Route path="prestige" element={<Level />} />
              <Route path="stones" element={<Stones />} />
              {/* 自動化三頁合成一頁；LINE「自動設定」指令連的是 /auto/settings */}
              <Route path="auto/settings" element={<Auto />} />
              <Route path="auto/*" element={<Navigate to="/auto/settings" replace />} />
              <Route path="trade/market" element={<Trade />} />
              <Route path="trade/my-listings" element={<Trade />} />
            </Route>
            <Route path="trade/sell" element={<ToTrade post="sell" />} />
            <Route path="trade/buy" element={<ToTrade post="buy" />} />
            <Route path="trade/listings/:id" element={<ToTrade />} />
            {/* 舊的一對一交易已淘汰：分享出去的舊連結導回市場 */}
            <Route path="trade/manage" element={<Navigate to="/trade/my-listings" replace />} />
            <Route path="trade/*" element={<Navigate to="/trade/market" replace />} />

            <Route element={<RequireAdmin />}>
              {/* 卡池／轉蛋活動／女神石商店是同一頁的三個分頁；/new、/:id/edit 打開編輯單 */}
              <Route element={<AdminLayout />}>
                <Route path="admin/gacha-pool" element={<AdminGacha tab="pool" />} />
                <Route path="admin/gacha-pool/new" element={<AdminGacha tab="pool" />} />
                <Route path="admin/gacha-pool/:id/edit" element={<AdminGacha tab="pool" />} />
                <Route path="admin/gacha-banner" element={<AdminGacha tab="banner" />} />
                <Route path="admin/gacha-banner/new" element={<AdminGacha tab="banner" />} />
                <Route path="admin/gacha-banner/:id/edit" element={<AdminGacha tab="banner" />} />
                <Route path="admin/gacha-shop" element={<AdminGacha tab="shop" />} />
                <Route path="admin/global-order" element={<AdminGlobalOrders />} />
                <Route path="admin/messages" element={<AdminMessages />} />
                <Route path="admin/coupons" element={<AdminCoupons />} />
                <Route path="admin/worldboss" element={<AdminWorldboss />} />
              </Route>
            </Route>
            {/* 固定路徑 new / players/:id 排在 :id 之前 */}
            <Route element={<RequireSponsorshipOwner />}>
              <Route path="owner/sponsorships" element={<SponsorshipLedger />} />
              <Route path="owner/sponsorships/new" element={<SponsorshipNew />} />
              <Route path="owner/sponsorships/players/:id" element={<SponsorshipPlayer />} />
              <Route path="owner/sponsorships/:id" element={<SponsorshipRecord />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
