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
  shopkeeper: {
    src: "/art/shopkeeper.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "看板娘半身頭像，拿著集點卡印章，背景透明",
  },
  shopkeeperCheer: {
    src: "/art/shopkeeperCheer.webp",
    ratio: "3 / 1",
    size: "1200×400",
    brief: "看板娘雙手舉起蓋好章的點單小票歡呼，身邊撒著小布丁與彩帶，背景透明",
  },
  // 首頁飄來飄去的宮子：同一個角色不同姿勢，人物置中、腳底對齊下緣，換姿勢時才不會跳
  miyakoCarry: {
    src: "/art/miyakoCarry.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief:
      "宮子全身（參考 docs/art-preview/miyako-sheet.png），雙手端著一盤布丁飄著，身體微微前傾，背景透明",
  },
  miyakoOops: {
    src: "/art/miyakoOops.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，盤上的布丁快滑掉，慌張道歉（載入失敗用），背景透明",
  },
  miyakoEmpty: {
    src: "/art/miyakoEmpty.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，捧著空布丁杯往裡看（空狀態用），背景透明",
  },
  miyakoOven: {
    src: "/art/miyakoOven.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，戴隔熱手套等烤箱裡的布丁（年度回顧未出爐），背景透明",
  },
  miyakoWave: {
    src: "/art/miyakoWave.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，一手揮手打招呼、笑開嘴露小虎牙，另一手抱著點單夾，背景透明",
  },
  miyakoStamp: {
    src: "/art/miyakoStamp.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，雙手舉著大印章正要往下蓋，表情專注，背景透明",
  },
  miyakoPeek: {
    src: "/art/miyakoPeek.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子從畫面右側探頭，只露出頭、肩和一隻手，身體在畫面外，背景透明",
  },
  miyakoCheer: {
    src: "/art/miyakoCheer.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子全身，雙手高舉歡呼、閉眼大笑，身邊飄小布丁和星光，背景透明",
  },
  miyakoSleep: {
    src: "/art/miyakoSleep.webp",
    ratio: "1 / 1",
    size: "512×512",
    brief: "宮子縮成一團飄著打瞌睡，抱著布丁抱枕，頭上冒 zZ，背景透明",
  },
  janken: { ...tile("猜拳：兩隻手比出剪刀石頭布，深焦糖舞台聚光"), src: "/art/janken.webp" },
  pageGroups: {
    ...tile("我的群組：圓桌上三杯布丁，上方三個對話泡泡"),
    src: "/art/pageGroups.webp",
  },
  pageTopics: {
    ...tile("聊天文字雲：對話泡泡疊成的雲，頂上一顆布丁"),
    src: "/art/pageTopics.webp",
  },
  pageSponsorship: { ...tile("贊助帳本：布丁杯造型的金幣罐"), src: "/art/pageSponsorship.webp" },
  worldboss: { ...tile("世界王：巨大魔獸剪影壓在舞台上，火光"), src: "/art/worldboss.webp" },
  race: { ...tile("蘭德索爾盃：奔跑的角色與終點旗，速度線"), src: "/art/race.webp" },
  market: { ...tile("交易市場：小攤位掛著角色卡，價目牌"), src: "/art/market.webp" },
  manual: { ...tile("使用手冊：攤開的布丁屋菜單本，書籤"), src: "/art/manual.webp" },
  pageAchievements: {
    ...tile("成就：獎盃上掛著三枚徽章，彩帶飄動"),
    src: "/art/pageAchievements.webp",
  },
  pageBag: { ...tile("背包：打開的布丁色收藏冊，插著角色卡"), src: "/art/pageBag.webp" },
  pageXp: { ...tile("經驗歷程：小小的溫度計與對話泡泡，上升的箭頭"), src: "/art/pageXp.webp" },
  pageAuto: { ...tile("自動化：發條布丁機器人，背後有齒輪"), src: "/art/pageAuto.webp" },
  pageRankings: {
    ...tile("排行榜：三個高低不同的布丁頒獎台，最高的插著小旗子"),
    src: "/art/pageRankings.webp",
  },
  hubGames: {
    src: "/art/hubGames.webp",
    ratio: "3 / 1",
    size: "1500×500",
    brief: "遊戲入口橫幅：競技場舞台、聚光燈",
  },
  hubMe: {
    src: "/art/hubMe.webp",
    ratio: "3 / 1",
    size: "1500×500",
    brief: "我的入口橫幅：書桌上攤開的集點卡、成就徽章、背包",
  },
  hubTrading: {
    src: "/art/hubTrading.webp",
    ratio: "3 / 1",
    size: "1500×500",
    brief: "交易入口橫幅：市集攤位與角色卡",
  },
  hubCommunity: {
    src: "/art/hubCommunity.webp",
    ratio: "3 / 1",
    size: "1500×500",
    brief: "群組入口橫幅：一群冒險者圍著布丁桌聊天",
  },
} satisfies Record<string, Art>;

export type ArtName = keyof typeof defs;
export const art: Record<ArtName, Art> = defs;
