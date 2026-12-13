// 插圖素材表：之後用 AI 產圖，把檔案放進 public/art/ 再填 src。
// 畫風、色票、各張完整提示詞：docs/art-direction.md
// src 可以是圖片（webp/png）或循環短片（webm/mp4，會自動靜音循環播放，減少動態時停在第一格）。
// ratio：保留的長寬比；size：建議輸出尺寸；brief：給產圖的內容說明。
export interface Art {
  /** 圖片（webp/png）或循環短片（webm/mp4）路徑；null = 還沒產 */
  src: string | null;
  ratio: string;
  size: string;
  brief: string;
}

const tile = (brief: string): Art => ({ src: null, ratio: "1 / 1", size: "512×512", brief });

const defs = {
  heroShop: {
    src: null,
    ratio: "16 / 9",
    size: "1920×1080（桌機裁 3:1 中段）",
    brief:
      "布丁屋店面：卡士達黃條紋遮雨棚、玻璃櫃裡排著布丁，看板娘在櫃檯後招手。可做 4 秒循環短片：遮雨棚輕晃、布丁 Q 彈",
  },
  shopkeeper: {
    src: null,
    ratio: "1 / 1",
    size: "512×512",
    brief: "看板娘半身頭像，拿著集點卡印章，背景透明",
  },
  janken: tile("猜拳：兩隻手比出剪刀石頭布，深焦糖舞台聚光"),
  worldboss: tile("世界王：巨大魔獸剪影壓在舞台上，火光"),
  race: tile("蘭德索爾盃：奔跑的角色與終點旗，速度線"),
  gacha: tile("轉蛋商店：裝滿彩色轉蛋的布丁造型扭蛋機"),
  bag: tile("背包：打開的冒險背包，掉出角色卡與女神石"),
  achievements: tile("成就：一排閃亮徽章別在焦糖色緞帶上"),
  prestige: tile("轉生：發光的布丁在星光中升起"),
  market: tile("交易市場：小攤位掛著角色卡，價目牌"),
  manual: tile("使用手冊：攤開的布丁屋菜單本，書籤"),
  pageSignin: tile("簽到：一張蓋滿紅色布丁章的集點卡，旁邊一支印章"),
  pageAchievements: tile("成就：獎盃上掛著三枚徽章，彩帶飄動"),
  pageBag: tile("背包：打開的布丁色收藏冊，插著角色卡"),
  pagePrestige: tile("轉生：布丁從光柱中重生，五顆星環繞"),
  pageXp: tile("經驗歷程：小小的溫度計與對話泡泡，上升的箭頭"),
  pageAuto: tile("自動化：發條布丁機器人，背後有齒輪"),
  hubGames: {
    src: null,
    ratio: "3 / 1",
    size: "1500×500",
    brief: "遊戲入口橫幅：競技場舞台、聚光燈",
  },
  hubMe: {
    src: null,
    ratio: "3 / 1",
    size: "1500×500",
    brief: "我的入口橫幅：書桌上攤開的集點卡、成就徽章、背包",
  },
  hubTrading: {
    src: null,
    ratio: "3 / 1",
    size: "1500×500",
    brief: "交易入口橫幅：市集攤位與角色卡",
  },
  hubCommunity: {
    src: null,
    ratio: "3 / 1",
    size: "1500×500",
    brief: "群組入口橫幅：一群冒險者圍著布丁桌聊天",
  },
} satisfies Record<string, Art>;

export type ArtName = keyof typeof defs;
export const art: Record<ArtName, Art> = defs;
