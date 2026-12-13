import { NavLink, Outlet, useLocation } from "react-router";
import {
  FlameIcon,
  MessagesSquareIcon,
  RadioTowerIcon,
  ShieldIcon,
  SparklesIcon,
  TicketIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import useAdminAccess from "./access";

// 後台外框：桌機左側一欄分區、手機頂部一排膠囊。舊的 11 個網址都還在，
// 卡池／轉蛋活動／女神石商店收進同一區的三個分頁。
const SECTIONS: { to: string; match: string; label: string; icon: LucideIcon }[] = [
  { to: "/admin/gacha-pool", match: "/admin/gacha-", label: "轉蛋", icon: SparklesIcon },
  {
    to: "/admin/global-order",
    match: "/admin/global-order",
    label: "全群指令",
    icon: MessagesSquareIcon,
  },
  { to: "/admin/messages", match: "/admin/messages", label: "訊息實況", icon: RadioTowerIcon },
  { to: "/admin/coupons", match: "/admin/coupons", label: "優惠券", icon: TicketIcon },
  { to: "/admin/worldboss", match: "/admin/worldboss", label: "世界王", icon: FlameIcon },
];

export default function AdminLayout() {
  const { pathname } = useLocation();
  const { level, canRead } = useAdminAccess();
  const current = SECTIONS.find(s => pathname.startsWith(s.match));
  // 等級不到 5 的管理員打任何 /api/admin 都會 403；訊息實況只看身分，照常開放
  const blocked = !canRead && current?.match !== "/admin/messages";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="mb-2 flex items-center gap-2 lg:mb-4">
          <h1 className="font-heading text-2xl font-black">後台</h1>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground tabular-nums"
            title="管理權限等級"
          >
            <ShieldIcon className="size-3" aria-hidden="true" />
            權限 {level}
          </span>
        </div>
        <nav aria-label="後台分區" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <ul className="flex w-max gap-2 lg:w-auto lg:flex-col lg:gap-1">
            {SECTIONS.map(s => {
              const on = s === current;
              return (
                <li key={s.to}>
                  <NavLink
                    to={s.to}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 items-center gap-2 rounded-full border-2 px-3.5 font-heading text-sm font-bold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:min-h-11 lg:rounded-xl",
                      on
                        ? "border-caramel bg-caramel text-custard dark:border-custard dark:bg-custard dark:text-on-custard"
                        : "border-caramel-soft text-muted-foreground hover:border-caramel hover:text-foreground lg:border-transparent"
                    )}
                  >
                    <s.icon className="size-4" aria-hidden="true" />
                    {s.label}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      <section className="min-w-0">
        {blocked ? (
          <div
            role="alert"
            className="rounded-[20px] border-2 border-caramel bg-card p-6 text-sm md:p-8"
          >
            <p className="font-heading text-lg font-bold">權限等級不足</p>
            <p className="mt-1 text-muted-foreground">
              後台資料需要權限 5 以上，目前是 {level}。訊息實況不受限制。
            </p>
          </div>
        ) : (
          <Outlet />
        )}
      </section>
    </div>
  );
}
