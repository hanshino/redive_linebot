import {
  HomeIcon,
  Gamepad2Icon,
  UserRoundIcon,
  ArrowLeftRightIcon,
  UsersRoundIcon,
  HandIcon,
  FlameIcon,
  TrophyIcon,
  StoreIcon,
  StampIcon,
  MedalIcon,
  SparklesIcon,
  ChartLineIcon,
  BackpackIcon,
  SwordIcon,
  BotIcon,
  ShoppingBasketIcon,
  TagIcon,
  CloudIcon,
  ListOrderedIcon,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  /** "user"：登入後才顯示 */
  auth?: "user";
  /** 屬於這一項的子頁路徑前綴 */
  also?: string[];
}

export type HubKey = "home" | "games" | "me" | "trading" | "community";

export interface Hub extends Omit<NavItem, "auth"> {
  key: HubKey;
  items: NavItem[];
}

// 五個入口：手機底部分頁、桌機頂部分頁＋下拉都用這份。
// `also`：屬於這一項的子頁路徑前綴，讓子頁也點亮它。
export const hubs: Hub[] = [
  { key: "home", label: "首頁", path: "/", icon: HomeIcon, items: [] },
  {
    key: "games",
    label: "遊戲",
    path: "/games",
    icon: Gamepad2Icon,
    items: [
      { label: "猜拳競技場", path: "/janken", icon: HandIcon },
      { label: "世界王", path: "/worldboss", icon: FlameIcon },
      { label: "蘭德索爾盃", path: "/race", icon: TrophyIcon },
      { label: "轉蛋商店", path: "/gacha/exchange", icon: StoreIcon, auth: "user" },
    ],
  },
  {
    key: "me",
    label: "我的",
    path: "/me",
    icon: UserRoundIcon,
    items: [
      { label: "簽到月曆", path: "/signin", icon: StampIcon, auth: "user" },
      { label: "成就", path: "/achievements", icon: MedalIcon, auth: "user" },
      { label: "轉生之路", path: "/prestige", icon: SparklesIcon, auth: "user" },
      { label: "經驗歷程", path: "/xp-history", icon: ChartLineIcon, auth: "user" },
      { label: "背包", path: "/bag", icon: BackpackIcon, auth: "user" },
      { label: "裝備", path: "/equipment", icon: SwordIcon, auth: "user" },
      { label: "自動化", path: "/auto/settings", icon: BotIcon, auth: "user", also: ["/auto/"] },
    ],
  },
  {
    key: "trading",
    label: "交易",
    path: "/trading",
    icon: ArrowLeftRightIcon,
    items: [
      {
        label: "角色交易所",
        path: "/trade/market",
        icon: ShoppingBasketIcon,
        also: ["/trade/listings", "/trade/buy"],
      },
      {
        label: "我的掛單",
        path: "/trade/my-listings",
        icon: TagIcon,
        auth: "user",
        also: ["/trade/sell"],
      },
    ],
  },
  {
    key: "community",
    label: "群組",
    path: "/community",
    icon: UsersRoundIcon,
    items: [
      { label: "排行榜", path: "/rankings", icon: ListOrderedIcon },
      {
        label: "我的群組",
        path: "/groups",
        icon: UsersRoundIcon,
        auth: "user",
        also: ["/group/", "/source/", "/panel/group/"],
      },
      { label: "聊天文字雲", path: "/topics", icon: CloudIcon, auth: "user" },
    ],
  },
];

export const adminLinks = [
  { label: "角色卡池", path: "/admin/gacha-pool" },
  { label: "轉蛋活動", path: "/admin/gacha-banner" },
  { label: "女神石商店", path: "/admin/gacha-shop" },
  { label: "全群指令", path: "/admin/global-order" },
  { label: "訊息實況", path: "/admin/messages" },
  { label: "優惠券", path: "/admin/coupons" },
  { label: "世界王管理", path: "/admin/worldboss" },
];

export const externalLinks = [
  { label: "巴哈更新串", url: "https://forum.gamer.com.tw/C.php?bsn=30861&snA=12030" },
  {
    label: "FB 粉絲團",
    url: "https://www.facebook.com/LINE%E5%B8%83%E4%B8%81%E6%A9%9F%E5%99%A8%E4%BA%BA-107652374176498",
  },
  { label: "GitHub 原始碼", url: "https://github.com/hanshino/redive_linebot" },
];

function matches(pathname: string, { path, also = [] }: { path: string; also?: string[] }) {
  if (path === "/") return pathname === "/";
  return [path, ...also].some(p =>
    p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)
  );
}

// 目前路徑屬於哪個入口（入口頁本身或它底下的功能頁）。
export function activeHub(pathname: string): HubKey | null {
  return (
    hubs.find(
      h => h.key !== "home" && (matches(pathname, h) || h.items.some(i => matches(pathname, i)))
    )?.key ?? (pathname === "/" ? "home" : null)
  );
}

export function canSee(item: NavItem, { loggedIn }: { loggedIn: boolean }) {
  return item.auth !== "user" || loggedIn;
}
