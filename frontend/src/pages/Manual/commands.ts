import {
  CloudSunIcon,
  FlagIcon,
  FlameIcon,
  HandIcon,
  MessageCircleIcon,
  ShieldIcon,
  SparklesIcon,
  UsersRoundIcon,
  WandSparklesIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";

// 指令寫法：{必填} [選填]。{@對象} 是在 LINE 裡標記一個人。
// 來源：app/src/app.js 的 OrderBased 與各 controller 的 router 陣列，改指令時一起改這裡。

export type Where = "group" | "user";
export type CostKey = "pickupCost" | "ensureCost";

export interface Command {
  say: string;
  /** 其他也認得的寫法 */
  alt?: string[];
  what: string;
  where?: Where;
  cost?: CostKey;
}

export type SectionKey =
  | "gacha"
  | "janken"
  | "worldboss"
  | "race"
  | "stones"
  | "level"
  | "group"
  | "custom"
  | "other"
  | "admin";

export interface Section {
  key: SectionKey;
  label: string;
  icon: LucideIcon;
  /** 對戰類：用舞台色 */
  stage?: boolean;
  admin?: boolean;
  commands: Command[];
}

export const SECTIONS: Section[] = [
  {
    key: "gacha",
    label: "轉蛋",
    icon: SparklesIcon,
    commands: [
      {
        say: "#抽 [標籤]",
        what: "十連抽。在群組裡每天第一抽會蓋簽到章，加標籤只抽那個卡池",
      },
      { say: "#消耗抽 [標籤]", what: "今天的每日一抽彩率提高", cost: "pickupCost" },
      { say: "#保證抽 [標籤]", what: "今天的每日一抽最後一張必出彩", cost: "ensureCost" },
      { say: "#歐洲抽 [標籤]", what: "活動期間限定，今天的每日一抽只從彩池抽" },
      { say: "#我的包包", alt: ["/mybag"], what: "看自己擁有的角色" },
      { say: "#我的角色", what: "看收集了幾隻角色" },
      { say: "#轉蛋商店", alt: ["#轉蛋兌換"], what: "用女神石直接換角色" },
      { say: "#升星 {角色名}", what: "花女神石幫角色升一星，開頭改成 ! 就不再確認" },
      { say: "#升滿星 {角色名}", what: "一次升到滿星，開頭改成 ! 就不再確認" },
      { say: "#自動設定", what: "設定每天自動抽卡、自動猜拳" },
    ],
  },
  {
    key: "janken",
    label: "猜拳",
    icon: HandIcon,
    stage: true,
    commands: [
      {
        say: "#決鬥 {@對手} [押注]",
        alt: ["#猜拳 {@對手} [押注]"],
        what: "跟標記的人猜拳，有押女神石才會動段位分",
        where: "group",
      },
      {
        say: "#猜拳擂台 [標題]",
        alt: ["#猜拳大賽"],
        what: "開一個擂台，群組裡誰都能上來挑戰你",
        where: "group",
      },
      { say: "#猜拳段位", what: "看自己的段位和分數" },
    ],
  },
  {
    key: "worldboss",
    label: "世界王",
    icon: FlameIcon,
    stage: true,
    commands: [
      {
        say: "#世界王",
        alt: ["#worldboss"],
        what: "看這一輪王的血量，群組開了攻擊功能就能直接出手",
      },
    ],
  },
  {
    key: "race",
    label: "賽跑",
    icon: FlagIcon,
    stage: true,
    commands: [
      { say: "#賽跑", what: "看目前這一場和每位角色的編號" },
      { say: "#賽跑下注 {編號} {金額}", what: "押女神石在一位角色身上，例如 #賽跑下注 1 500" },
      { say: "#賽跑紀錄", what: "最近 10 筆下注和結果" },
    ],
  },
  {
    key: "stones",
    label: "女神石與交易",
    icon: WalletIcon,
    commands: [
      { say: "#我的女神石", alt: ["#我的錢錢"], what: "看女神石餘額" },
      { say: "#市場", what: "公開市場，看自己開了幾張委託" },
      { say: "#轉帳 {@對象} {金額}", what: "把女神石轉給標記的人，10 秒內要按確認" },
      { say: "#快速轉帳 {@對象} {金額}", what: "不用確認，直接轉出" },
      { say: "#兌換 {兌換碼}", what: "兌換活動序號" },
      { say: "#訂閱兌換 {兌換碼}", what: "兌換訂閱禮包" },
      {
        say: "#我要買月卡 {張數}",
        what: "張數填 1、3 或 5，各要 50 萬、135 萬、220 萬女神石",
        where: "user",
      },
    ],
  },
  {
    key: "level",
    label: "說話等級",
    icon: CloudSunIcon,
    commands: [
      { say: "#我的狀態", alt: ["/me"], what: "看自己的等級、經驗和排名" },
      { say: "#你的狀態 {@對象}", what: "看標記的人的等級" },
      { say: "#經驗歷程", what: "最近每天拿到多少經驗" },
      { say: "#今天天氣", what: "今天的經驗天氣，會影響聊天拿到的經驗" },
      { say: "#轉生狀態", alt: ["!轉生狀態"], what: "轉生進度和試煉" },
      { say: "#轉生", what: "打開轉生頁，Lv.100 後挑戰試煉、選祝福" },
      { say: "#成就", what: "看解鎖了哪些成就、哪些快完成" },
      { say: "#稱號", what: "看自己拿到的稱號" },
    ],
  },
  {
    key: "group",
    label: "群組",
    icon: UsersRoundIcon,
    commands: [
      {
        say: "#群組設定",
        alt: [".groupconfig"],
        what: "群組管理卡：功能開關、Discord 轉發、歡迎訊息",
        where: "group",
      },
      { say: "#group", alt: ["/group"], what: "用文字列出各功能開了沒", where: "group" },
      {
        say: "#自訂頭像 {名稱} [圖片網址]",
        what: "換機器人在這個群組的名字和頭像，只換圖片也可以",
        where: "group",
      },
      { say: "#群組話題 [7]", what: "群組近 30 天最常出現的字，加 7 只看 7 天", where: "group" },
      { say: "#我的文字雲 [7]", what: "自己近 30 天常說的字，在群組裡只算這個群" },
      {
        say: "誰的問題",
        alt: ["誰在搞"],
        what: "訊息裡有這幾個字，就隨機點名最近 30 分鐘說過話的人",
        where: "group",
      },
      { say: "#三刀出完", alt: ["#done"], what: "戰隊戰回報今天三刀出完", where: "group" },
      { say: "#三刀重置", alt: ["#reset"], what: "收回今天的出完回報", where: "group" },
      {
        say: "#出完沒 [日期]",
        alt: ["#gblist"],
        what: "看今天（或這個月某一天）誰出完了",
        where: "group",
      },
    ],
  },
  {
    key: "custom",
    label: "自訂指令",
    icon: WandSparklesIcon,
    commands: [
      {
        say: "#新增指令 {指令} {回覆}",
        what: "整句打對才回。回覆用 | 分成好幾則，https 圖片網址會變成圖片",
      },
      { say: "#新增關鍵字指令 {關鍵字} {回覆}", what: "訊息裡出現關鍵字就回" },
      { say: "#指令列表", alt: [".orderlist"], what: "這個聊天室有哪些自訂指令" },
      {
        say: "#刪除指令 {指令}",
        alt: ["#移除指令 {指令}"],
        what: "刪掉一個自訂指令，同名有好幾個時會讓你選",
      },
    ],
  },
  {
    key: "other",
    label: "聊天與其他",
    icon: MessageCircleIcon,
    commands: [
      { say: "{@布丁} {想說的話}", what: "標記機器人就能跟它聊天" },
      { say: "/resetsession", what: "讓機器人忘掉剛剛的對話" },
      { say: "#圖片上傳", what: "回覆一張圖片並打這個指令，換到圖片網址" },
      { say: "#實用連結", alt: ["/link", "#連結"], what: "常用頁面的連結" },
      { say: "#使用說明", alt: ["/help"], what: "機器人簡介和這本手冊的入口" },
      { say: "#轉職", what: "Lv.30 後接轉職任務", where: "user" },
      { say: "#我的職業", what: "看自己的職業", where: "user" },
      { say: "/source", what: "看這則訊息的來源 ID，回報問題時附上" },
    ],
  },
  {
    key: "admin",
    label: "管理員",
    icon: ShieldIcon,
    admin: true,
    commands: [
      { say: ".後台管理", alt: ["/system"], what: "後台入口" },
      { say: "!alias {別名}={指令}", what: "新增別名，訊息開頭是別名就換成指令" },
      {
        say: "!coupon add {兌換碼} --start= --end= --reward=",
        what: "新增兌換碼，時間與獎項用參數帶",
      },
      { say: "/addad {訊息} --title=", what: "新增廣告訊息，可加 --senderName --senderIcon" },
      { say: "/state", what: "看機器人在這個聊天室存的狀態" },
    ],
  },
];

export interface Token {
  text: string;
  /** required：{…}；optional：[…] */
  kind: "plain" | "required" | "optional";
}

export function tokenize(say: string): Token[] {
  return say
    .split(/(\{[^}]+\}|\[[^\]]+\])/)
    .filter(Boolean)
    .map(part =>
      part.startsWith("{")
        ? { text: part.slice(1, -1), kind: "required" }
        : part.startsWith("[")
          ? { text: part.slice(1, -1), kind: "optional" }
          : { text: part, kind: "plain" }
    );
}

/**
 * 點下去要做什麼：沒有必填參數就整句送出（選填的拿掉）；
 * 有必填參數就複製到第一個空格前，讓人貼上再補。
 */
export function actionText(say: string): { text: string; complete: boolean } {
  const tokens = tokenize(say);
  const first = tokens.findIndex(t => t.kind === "required");
  if (first === -1) {
    return {
      text: tokens
        .filter(t => t.kind === "plain")
        .map(t => t.text)
        .join("")
        .trim(),
      complete: true,
    };
  }
  const head = tokens
    .slice(0, first)
    .filter(t => t.kind === "plain")
    .map(t => t.text)
    .join("")
    .trim();
  return { text: head ? `${head} ` : "", complete: false };
}

/** 搜尋：不分大小寫，比對寫法、別名寫法、說明與分類名 */
export function matches(c: Command, section: Section, q: string) {
  if (!q) return true;
  const hay = [c.say, ...(c.alt ?? []), c.what, section.label].join(" ").toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(w => hay.includes(w));
}
