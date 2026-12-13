import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router";
import {
  BookOpenIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  HeartHandshakeIcon,
  LogInIcon,
  LogOutIcon,
  MoonIcon,
  WrenchIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import useLiff from "@/context/useLiff";
import { useColorMode, toggleColorMode } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { adminLinks, externalLinks } from "@/nav";
import type { Profile } from "@/types/api";

// 帳號選單：桌機是頭像下的下拉，手機是從底部滑出的抽屜（右上角單手按不到，下拉又會蓋住內容）。
// 只放「跟我這個帳號有關」的事；管理功能收成一項，外部連結縮成最底下一排小字。

const desktop = window.matchMedia("(min-width: 768px)");
const useDesktop = () =>
  useSyncExternalStore(
    l => {
      desktop.addEventListener("change", l);
      return () => desktop.removeEventListener("change", l);
    },
    () => desktop.matches
  );

function MemberCard({ profile }: { profile: Profile | null }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-stage p-3 text-stage-foreground">
      <Avatar className="size-12 border-2 border-custard/60">
        <AvatarImage src={profile?.pictureUrl} alt="" />
        <AvatarFallback className="bg-miyako font-heading text-lg font-black text-white">
          {profile?.displayName?.[0] ?? "布"}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate font-heading text-lg font-black">
          {profile?.displayName ?? "冒險者"}
        </p>
        <p className="text-xs text-stage-foreground/70">布丁屋會員</p>
      </div>
    </div>
  );
}

function ExternalRow() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 px-2 pt-1 text-xs text-muted-foreground">
      {externalLinks.map(l => (
        <li key={l.url}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 rounded hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {l.label}
            <ExternalLinkIcon className="size-3" aria-hidden="true" />
            <span className="sr-only">（另開新視窗）</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function SheetRow({
  to,
  icon,
  children,
  onNavigate,
}: {
  to: string;
  icon: ReactNode;
  children: ReactNode;
  onNavigate: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-base transition-colors active:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-5"
    >
      {icon}
      {children}
    </Link>
  );
}

const row = "min-h-11 gap-3 rounded-xl px-3 text-[15px]";

export default function AccountMenu() {
  const { ready, loggedIn, isAdmin, profile, login, logout } = useLiff();
  const mode = useColorMode();
  const isDesktop = useDesktop();
  const [sheetOpen, setSheetOpen] = useState(false);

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
  const dark = mode === "dark";

  const trigger = (
    <button
      type="button"
      aria-label="帳號選單"
      onClick={isDesktop ? undefined : () => setSheetOpen(true)}
      className="rounded-full outline-offset-2 motion-safe:transition-transform motion-safe:active:scale-95"
    >
      <Avatar className="size-11 border-2 border-on-custard">
        <AvatarImage src={profile?.pictureUrl} alt="" />
        <AvatarFallback className="bg-miyako text-white">
          {profile?.displayName?.[0] ?? "布"}
        </AvatarFallback>
      </Avatar>
    </button>
  );

  if (isDesktop) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={14}
          className="w-72 rounded-[20px] border-2 border-caramel p-2 shadow-pop ring-0"
        >
          <MemberCard profile={profile} />
          <div className="mt-2 grid gap-0.5">
            <DropdownMenuItem asChild className={row}>
              <Link to="/panel/manual">
                <BookOpenIcon /> 使用手冊
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              className={row}
              onSelect={e => {
                e.preventDefault(); // 切換後選單留著，看得到開關變了
                toggleColorMode();
              }}
            >
              <MoonIcon /> 深色模式
              <Switch
                checked={dark}
                tabIndex={-1}
                aria-hidden="true"
                className="pointer-events-none ml-auto"
              />
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className={row}>
                  <WrenchIcon /> 管理後台
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-48 rounded-2xl border-2 border-caramel p-1.5 shadow-pop ring-0">
                  {adminLinks.map(l => (
                    <DropdownMenuItem key={l.path} asChild className="min-h-10 rounded-lg px-3">
                      <Link to={l.path}>{l.label}</Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {owner && (
              <DropdownMenuItem asChild className={row}>
                <Link to="/owner/sponsorships">
                  <HeartHandshakeIcon /> 贊助管理
                </Link>
              </DropdownMenuItem>
            )}
          </div>
          <DropdownMenuSeparator className="my-2" />
          <DropdownMenuItem onSelect={logout} className={row}>
            <LogOutIcon /> 登出
          </DropdownMenuItem>
          <ExternalRow />
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <>
      {trigger}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          showCloseButton={false}
          onOpenAutoFocus={e => e.preventDefault()}
          side="bottom"
          className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-3xl px-4 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <div
            aria-hidden="true"
            className="mx-auto -mt-2 h-1.5 w-10 rounded-full bg-caramel-soft"
          />
          <SheetTitle className="sr-only">帳號選單</SheetTitle>
          <SheetDescription className="sr-only">使用手冊、深色模式與登出</SheetDescription>
          <MemberCard profile={profile} />
          <nav aria-label="帳號" className="grid gap-0.5">
            <SheetRow
              onNavigate={() => setSheetOpen(false)}
              to="/panel/manual"
              icon={<BookOpenIcon />}
            >
              使用手冊
            </SheetRow>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-base active:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <MoonIcon className="size-5" aria-hidden="true" />
              深色模式
              <Switch checked={dark} onCheckedChange={toggleColorMode} className="ml-auto" />
            </label>
            {isAdmin && (
              <details className="group rounded-xl">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-3 text-base active:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  <WrenchIcon className="size-5" aria-hidden="true" />
                  管理後台
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="ml-auto size-4 transition-transform group-open:rotate-90"
                  />
                </summary>
                <ul className="grid grid-cols-2 gap-1 pb-1 pl-11">
                  {adminLinks.map(l => (
                    <li key={l.path}>
                      <Link
                        to={l.path}
                        onClick={() => setSheetOpen(false)}
                        className="flex min-h-11 items-center rounded-lg px-2 text-sm active:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {owner && (
              <SheetRow
                onNavigate={() => setSheetOpen(false)}
                to="/owner/sponsorships"
                icon={<HeartHandshakeIcon />}
              >
                贊助管理
              </SheetRow>
            )}
          </nav>
          <hr className="border-caramel-soft" />
          <button
            type="button"
            onClick={logout}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-xl px-3 text-base active:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            )}
          >
            <LogOutIcon className="size-5" aria-hidden="true" /> 登出
          </button>
          <ExternalRow />
        </SheetContent>
      </Sheet>
    </>
  );
}
