import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import AppShell from "@/layouts/AppShell";
import LiffLayout from "@/layouts/LiffLayout";
import RequireAdmin from "@/components/RequireAdmin";
import RequireSponsorshipOwner from "@/components/RequireSponsorshipOwner";
import Home from "@/pages/Home";
import HubPage from "@/pages/HubPage";
import Rebuilding from "@/pages/Rebuilding";
import RequireLogin from "@/components/RequireLogin";
import Achievements from "@/pages/Achievements";
import Bag from "@/pages/Bag";

// 每個 v1 網址都要留著：Flex 卡與 LIFF 深連結指向它們。還沒重寫的先掛 <Rebuilding />。
// 清單與進度：docs/plans/frontend-v2.md
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/liff/:size/*" element={<LiffLayout />} />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="games" element={<HubPage hubKey="games" />} />
          <Route path="me" element={<HubPage hubKey="me" />} />
          <Route path="trading" element={<HubPage hubKey="trading" />} />
          <Route path="community" element={<HubPage hubKey="community" />} />

          <Route path="rankings" element={<Rebuilding />} />
          <Route path="janken" element={<Rebuilding />} />
          <Route path="worldboss" element={<Rebuilding />} />
          <Route path="race" element={<Rebuilding />} />
          <Route path="race/bet" element={<Rebuilding />} />
          <Route path="race/:raceId" element={<Rebuilding />} />
          <Route path="gacha/exchange" element={<Rebuilding />} />
          <Route path="equipment" element={<Rebuilding />} />
          <Route path="trade/market" element={<Rebuilding />} />
          <Route path="trade/sell" element={<Rebuilding />} />
          <Route path="trade/buy" element={<Rebuilding />} />
          <Route path="trade/my-listings" element={<Rebuilding />} />
          <Route path="trade/listings/:id" element={<Rebuilding />} />
          <Route path="groups" element={<Rebuilding />} />
          <Route path="group/:groupId/record" element={<Rebuilding />} />
          <Route path="group/:groupId/config" element={<Rebuilding />} />
          <Route path="group/:groupId/battle" element={<Rebuilding />} />
          <Route path="panel/manual" element={<Rebuilding />} />
          <Route path="panel/group/battle/control" element={<Rebuilding />} />
          <Route path="panel/group/battle/:week?/:boss?" element={<Rebuilding />} />
          <Route path="source/:sourceId/customer/orders" element={<Rebuilding />} />
          <Route path="achievements" element={<Achievements />} />
          <Route path="prestige" element={<Rebuilding />} />
          <Route path="xp-history" element={<Rebuilding />} />
          <Route path="xp-history/about" element={<Rebuilding />} />
          <Route path="auto/settings" element={<Rebuilding />} />
          <Route path="auto/history" element={<Rebuilding />} />
          <Route path="auto/match" element={<Rebuilding />} />
          <Route path="topics" element={<Rebuilding />} />
          {/* 簽到月曆併進首頁的集點聯；Bot 卡片的舊連結導到首頁並打開月曆 */}
          <Route path="signin" element={<Navigate to="/?stamps=1" replace />} />
          <Route element={<RequireLogin />}>
            <Route path="bag" element={<Bag />} />
          </Route>
          {/* 舊的一對一交易已淘汰：分享出去的舊連結導回市場 */}
          <Route path="trade/manage" element={<Navigate to="/trade/my-listings" replace />} />
          <Route path="trade/*" element={<Navigate to="/trade/market" replace />} />

          <Route element={<RequireAdmin />}>
            <Route path="admin/gacha-pool" element={<Rebuilding />} />
            <Route path="admin/gacha-pool/new" element={<Rebuilding />} />
            <Route path="admin/gacha-pool/:id/edit" element={<Rebuilding />} />
            <Route path="admin/gacha-banner" element={<Rebuilding />} />
            <Route path="admin/gacha-banner/new" element={<Rebuilding />} />
            <Route path="admin/gacha-banner/:id/edit" element={<Rebuilding />} />
            <Route path="admin/gacha-shop" element={<Rebuilding />} />
            <Route path="admin/global-order" element={<Rebuilding />} />
            <Route path="admin/messages" element={<Rebuilding />} />
            <Route path="admin/coupons" element={<Rebuilding />} />
            <Route path="admin/worldboss" element={<Rebuilding />} />
          </Route>
          {/* 固定路徑 new / players/:id 排在 :id 之前 */}
          <Route element={<RequireSponsorshipOwner />}>
            <Route path="owner/sponsorships" element={<Rebuilding />} />
            <Route path="owner/sponsorships/new" element={<Rebuilding />} />
            <Route path="owner/sponsorships/players/:id" element={<Rebuilding />} />
            <Route path="owner/sponsorships/:id" element={<Rebuilding />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
