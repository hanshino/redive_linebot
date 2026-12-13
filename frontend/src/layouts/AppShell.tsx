import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { motion } from "motion/react";
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  LogInIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import useLiff from "@/context/useLiff";
import { useColorMode, toggleColorMode } from "@/lib/theme";
import { activeHub, adminLinks, canSee, externalLinks, hubs } from "@/nav";
import { cn } from "@/lib/utils";

// 入口頁與首頁是「頂層」，不顯示返回鍵。
const TOP_LEVEL = new Set(hubs.map(h => h.path));

const tabClass = (active: boolean) =>
  cn(
    "inline-flex h-10 items-center rounded-full px-4 font-heading text-[15px] font-bold transition-colors",
    active ? "bg-on-custard text-custard" : "text-on-custard hover:bg-on-custard/10"
  );

function DesktopNav({ pathname, loggedIn }: { pathname: string; loggedIn: boolean }) {
  const current = activeHub(pathname);
  return (
    <NavigationMenu viewport={false} className="hidden md:flex">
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
            <NavigationMenuItem key={hub.key}>
              <NavigationMenuTrigger
                className={cn(
                  tabClass(current === hub.key),
                  // 選中時保留深色膠囊；bg-transparent 只給沒選中的，否則會蓋掉膠囊、字變隱形
                  current !== hub.key && "bg-transparent",
                  "data-open:bg-on-custard data-open:text-custard"
                )}
              >
                {hub.label}
              </NavigationMenuTrigger>
              <NavigationMenuContent className="rounded-[18px]! border-2 border-caramel bg-card! p-3 shadow-[0_12px_32px_rgb(59_30_12/0.18)]!">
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

function AccountMenu() {
  const { ready, loggedIn, isAdmin, profile, login, logout } = useLiff();
  const mode = useColorMode();
  if (!ready) return null;
  if (!loggedIn) {
    return (
      <Button
        size="sm"
        onClick={login}
        className="bg-on-custard text-custard hover:bg-on-custard/90"
      >
        <LogInIcon data-icon="inline-start" /> 登入
      </Button>
    );
  }
  const owner = profile?.canManageSponsorship === true;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="rounded-full outline-offset-2" aria-label="帳號選單">
          <Avatar className="size-10 border-2 border-on-custard">
            <AvatarImage src={profile?.pictureUrl} alt="" />
            <AvatarFallback className="bg-miyako text-white">
              {profile?.displayName?.[0] ?? "布"}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-2xl border-2 border-caramel">
        <DropdownMenuLabel className="font-heading">
          {profile?.displayName ?? "冒險者"}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/panel/manual">使用手冊</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={toggleColorMode}>
          {mode === "dark" ? <SunIcon /> : <MoonIcon />}
          {mode === "dark" ? "淺色模式" : "深色模式"}
        </DropdownMenuItem>
        {isAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                管理員
              </DropdownMenuLabel>
              {adminLinks.map(l => (
                <DropdownMenuItem key={l.path} asChild>
                  <Link to={l.path}>{l.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
        {owner && (
          <DropdownMenuItem asChild>
            <Link to="/owner/sponsorships">贊助管理</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {externalLinks.map(l => (
          <DropdownMenuItem key={l.url} asChild>
            <a href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label}
              <ExternalLinkIcon className="ml-auto opacity-60" aria-label="另開新視窗" />
            </a>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logout}>
          <LogOutIcon /> 登出
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BottomTabs({ pathname }: { pathname: string }) {
  const current = activeHub(pathname);
  return (
    <nav
      aria-label="主選單"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-caramel-soft bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-16 grid-cols-5">
        {hubs.map(hub => {
          const active = current === hub.key;
          return (
            <li key={hub.key}>
              <NavLink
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
                      className="absolute inset-0 rounded-full bg-custard"
                    />
                  )}
                  <hub.icon
                    className={cn("relative size-5", active && "text-on-custard")}
                    aria-hidden="true"
                  />
                </span>
                {hub.label}
              </NavLink>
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
  // key 為 "default" 代表進站第一頁（從聊天室點進來），沒有站內上一頁，navigate(-1) 會跳出 LIFF。
  const canGoBack = key !== "default" && !TOP_LEVEL.has(pathname);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 bg-custard text-on-custard">
        {/* 店面遮雨棚的波浪下緣 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full h-3 bg-[radial-gradient(circle_at_12px_0,var(--custard)_11px,transparent_11.5px)] bg-size-[24px_12px] bg-repeat-x motion-safe:animate-[awning-sway_4s_ease-in-out_infinite]"
        />
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 md:gap-6 md:px-6">
          {canGoBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(-1)}
              aria-label="返回上一頁"
              className="text-on-custard hover:bg-on-custard/10"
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
        <Outlet />
      </main>
      {!compact && <BottomTabs pathname={pathname} />}
      <Toaster position="top-center" />
    </div>
  );
}
