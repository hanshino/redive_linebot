import { Suspense } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { motion } from "motion/react";
import { ArrowLeftIcon } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import AccountMenu from "@/components/AccountMenu";
import { Button } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import useLiff from "@/context/useLiff";
import { activeHub, canSee, hubs } from "@/nav";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";

// 入口頁與首頁是「頂層」，不顯示返回鍵。
const TOP_LEVEL = new Set(hubs.map(h => h.path));

const tabClass = (active: boolean) =>
  cn(
    "inline-flex h-10 items-center rounded-full px-4 font-heading text-[15px] font-bold transition-colors",
    active
      ? "border-2 border-on-miyako bg-cream text-on-miyako"
      : "border-2 border-transparent text-on-miyako hover:bg-cream/50 active:bg-cream/70"
  );

function DesktopNav({ pathname, loggedIn }: { pathname: string; loggedIn: boolean }) {
  const current = activeHub(pathname);
  return (
    <NavigationMenu
      viewport={false}
      className="hidden md:flex"
      onValueChange={v => v && track("nav_open", { hub: v })}
    >
      <NavigationMenuList className="gap-1">
        {hubs.map(hub =>
          hub.items.length === 0 ? (
            <NavigationMenuItem key={hub.key}>
              <NavigationMenuLink asChild>
                <Link to={hub.path} className={tabClass(current === hub.key)}>
                  {hub.label}
                </Link>
              </NavigationMenuLink>
            </NavigationMenuItem>
          ) : (
            // 下拉面板以整排選單置中（不是對齊各自的按鈕），平板寬度下右邊的面板才不會超出畫面
            <NavigationMenuItem key={hub.key} value={hub.key} className="static">
              <NavigationMenuTrigger
                // 只用點擊開關：hover 開 + 點擊又關，會讓第一下點擊把選單關掉
                onPointerMove={e => e.preventDefault()}
                onPointerLeave={e => e.preventDefault()}
                className={cn(
                  tabClass(current === hub.key),
                  // 選中時保留奶白膠囊；bg-transparent 只給沒選中的，否則會蓋掉膠囊、字變隱形
                  current !== hub.key && "bg-transparent focus:bg-transparent",
                  // 打開的選單和目前所在的分頁要分得出來：目前分頁維持奶白膠囊加可可框，
                  // 只是打開的用淺色底（蓋掉 shadcn 預設的 data-open 底色）
                  current === hub.key
                    ? "focus:bg-cream data-open:bg-cream data-open:text-on-miyako data-open:hover:bg-cream data-open:focus:bg-cream"
                    : "data-open:bg-cream/60 data-open:hover:bg-cream/60 data-open:focus:bg-cream/60"
                )}
              >
                {hub.label}
              </NavigationMenuTrigger>
              <NavigationMenuContent
                onPointerLeave={e => e.preventDefault()}
                className="left-1/2! -ml-[244px] rounded-[18px]! border-2 border-caramel bg-card! p-3 shadow-pop!"
              >
                <ul className="grid w-[460px] grid-cols-2 gap-1">
                  {hub.items
                    .filter(i => canSee(i, { loggedIn }))
                    .map(item => (
                      <li key={item.path}>
                        <NavigationMenuLink asChild>
                          <Link
                            to={item.path}
                            className="flex items-center gap-3 rounded-xl p-3 hover:bg-slot focus:bg-slot"
                          >
                            <item.icon
                              className="size-5 shrink-0 text-currency"
                              aria-hidden="true"
                            />
                            <span className="font-heading font-bold">{item.label}</span>
                          </Link>
                        </NavigationMenuLink>
                      </li>
                    ))}
                  <li className="col-span-2 border-t border-dashed border-caramel-soft pt-1">
                    <NavigationMenuLink asChild>
                      <Link
                        to={hub.path}
                        className="block rounded-xl p-2.5 text-sm text-muted-foreground hover:bg-slot"
                      >
                        全部{hub.label}
                      </Link>
                    </NavigationMenuLink>
                  </li>
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
          )
        )}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function BottomTabs({ pathname }: { pathname: string }) {
  const current = activeHub(pathname);
  return (
    <nav
      aria-label="主選單"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-caramel-soft bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-16 auto-cols-fr grid-flow-col">
        {hubs.map(hub => {
          const active = current === hub.key;
          return (
            <li key={hub.key}>
              <Link
                to={hub.path}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 font-heading text-xs",
                  active ? "font-bold text-foreground" : "text-muted-foreground"
                )}
              >
                <span className="relative grid h-7 w-12 place-items-center">
                  {active && (
                    // 選中的膠囊在分頁間滑過去
                    <motion.span
                      layoutId="tab-pill"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      className="absolute inset-0 rounded-full bg-miyako"
                    />
                  )}
                  <hub.icon
                    className={cn("relative size-5", active && "text-on-miyako")}
                    aria-hidden="true"
                  />
                </span>
                {hub.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function AppShell() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const { loggedIn, liffContext } = useLiff();
  // LIFF tall / compact 視窗是從聊天室開來做單一件事，不放底部分頁。
  const compact = liffContext?.viewType && liffContext.viewType !== "full";
  // React Router 把站內堆疊位置記在 history.state.idx；0 代表沒有站內上一頁（從聊天室點進來，
  // 或之後只做過 replace 導覽）。只看 location.key 會在 replace 之後誤判，navigate(-1) 會跳出 LIFF。
  // key 列在這裡讓每次導覽都重新讀一次。
  const idx = key ? ((window.history.state as { idx?: number } | null)?.idx ?? 0) : 0;
  const canGoBack = idx > 0 && !TOP_LEVEL.has(pathname);

  return (
    <div className="min-h-dvh">
      {/* 手機已經有底部分頁，頂欄跟著捲走，把高度讓給內容；平板以上才黏在頂端 */}
      <header className="relative z-40 bg-miyako text-on-miyako md:sticky md:top-0">
        {/* 遮雨棚下緣：棚面純水藍讓標題好讀，藍白相間只在波浪垂簾，可可描邊讓白波浪在奶白紙面上也看得到 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full h-3 bg-[radial-gradient(circle_at_12px_0,var(--miyako)_11px,transparent_11.5px),radial-gradient(circle_at_36px_0,var(--cream)_11px,transparent_11.5px)] bg-size-[48px_12px] bg-repeat-x drop-shadow-[0_1.5px_0_var(--on-miyako)] motion-safe:animate-[awning-sway_4s_ease-in-out_infinite]"
        />
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 md:gap-6 md:px-6">
          {canGoBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(-1)}
              aria-label="返回上一頁"
              className="text-on-miyako hover:bg-on-miyako/10"
            >
              <ArrowLeftIcon className="size-5" />
            </Button>
          )}
          <Link to="/" className="font-heading text-xl font-black whitespace-nowrap">
            布丁機器人
          </Link>
          <div className="flex flex-1 justify-center">
            <DesktopNav pathname={pathname} loggedIn={loggedIn} />
          </div>
          <AccountMenu />
        </div>
      </header>
      <main
        className={cn(
          "mx-auto max-w-6xl px-4 py-4 md:px-6 md:py-8",
          compact ? "pb-6" : "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10"
        )}
      >
        {/* 頁面按需載入：載入中保留頂欄與底部分頁，內容區先留空位 */}
        <Suspense fallback={<div aria-busy="true" className="min-h-[60vh]" />}>
          <Outlet />
        </Suspense>
      </main>
      {!compact && <BottomTabs pathname={pathname} />}
      <Toaster position="top-center" />
    </div>
  );
}
