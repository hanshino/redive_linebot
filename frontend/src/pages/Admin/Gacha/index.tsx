import { useEffect } from "react";
import { NavLink } from "react-router";
import LoadError from "@/components/LoadError";
import { cn } from "@/lib/utils";
import { useAdminList } from "../api";
import type { PoolCharacter } from "../types";
import Banners from "./Banners";
import Pool from "./Pool";
import Shop from "./Shop";

export type GachaTab = "pool" | "banner" | "shop";

const TABS: { tab: GachaTab; to: string; label: string }[] = [
  { tab: "pool", to: "/admin/gacha-pool", label: "角色卡池" },
  { tab: "banner", to: "/admin/gacha-banner", label: "轉蛋活動" },
  { tab: "shop", to: "/admin/gacha-shop", label: "女神石商店" },
];

// 轉蛋：卡池、活動、商店都是同一份角色資料，收成一區三分頁。
// /new 與 /:id/edit 這些舊網址打開同一頁的編輯單。
export default function AdminGacha({ tab }: { tab: GachaTab }) {
  const pool = useAdminList<PoolCharacter>("/api/admin/gacha-pool");

  useEffect(() => {
    document.title = `${TABS.find(t => t.tab === tab)?.label} · 後台`;
  }, [tab]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <nav aria-label="轉蛋分頁">
        <ul className="inline-flex rounded-full border-2 border-caramel-soft p-1">
          {TABS.map(t => (
            <li key={t.tab}>
              <NavLink
                to={t.to}
                aria-current={t.tab === tab ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center rounded-full px-3.5 font-heading text-sm font-bold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  t.tab === tab
                    ? "bg-caramel text-custard dark:bg-custard dark:text-on-custard"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {pool.error ? (
        <LoadError message="卡池資料載入失敗。" onRetry={pool.reload} />
      ) : (
        <>
          {tab === "pool" && <Pool pool={pool.list} refresh={pool.refresh} />}
          {tab === "banner" && <Banners pool={pool.list} />}
          {tab === "shop" && <Shop pool={pool.list} />}
        </>
      )}
    </div>
  );
}
