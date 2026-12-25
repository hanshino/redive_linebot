import { fieldsOf } from "../util/requestBody";
import * as umami from "../util/umami";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    isPayload: boolean;
    payload: string | null;
    source: { type: string; groupId?: string };
    message: { text: string };
  };
}

/**
 * 指令 mapping 表
 * 順序很重要：更精確的 pattern 要放前面
 */
const commandMap = [
  // === princess ===
  { pattern: /^[/#.]消耗抽/, name: "gacha_pickup", category: "princess" },
  { pattern: /^[/#.]歐洲抽/, name: "gacha_europe", category: "princess" },
  { pattern: /^[/#.]保證抽/, name: "gacha_ensure", category: "princess" },
  { pattern: /^[/#.]抽/, name: "gacha_play", category: "princess" },
  { pattern: /^[#.]我的包包$|^\/mybag$/i, name: "gacha_bag", category: "princess" },
  { pattern: /^[#.](三刀出完|出完三刀|done)$/, name: "battle_done", category: "princess" },
  { pattern: /^[#.](三刀重置|重置三刀|reset)$/, name: "battle_reset", category: "princess" },
  { pattern: /^[#.](出完沒|趕快出|gblist)/, name: "battle_list", category: "princess" },
  { pattern: /^[!#/]升滿星/, name: "character_full_rankup", category: "princess" },
  { pattern: /^[!#/]升星/, name: "character_rankup", category: "princess" },
  { pattern: /^[.#]轉蛋(兌換|商店)/, name: "godstone_shop", category: "princess" },

  // === application: level & status ===
  { pattern: /^(#我的狀態|\/me)$/, name: "level_status", category: "application" },
  { pattern: /^[.#/](你的狀態|you)/, name: "level_friend_status", category: "application" },
  { pattern: /^#狀態\s/, name: "level_friend_search", category: "application" },
  { pattern: /^#等級排行$/, name: "level_rank", category: "application" },

  // === application: orders ===
  { pattern: /^[#.]?(指令列表|orderlist)$/, name: "order_list", category: "application" },
  { pattern: /^[#.]?新增關鍵字指令/, name: "order_create_keyword", category: "application" },
  { pattern: /^[#.]?新增指令/, name: "order_create", category: "application" },
  { pattern: /^[#.]?[移刪]除指令/, name: "order_delete", category: "application" },

  // === application: group ===
  {
    pattern: /^[#.]?(群組(設定|狀態|管理)|groupconfig)$/i,
    name: "group_config",
    category: "application",
  },
  { pattern: /^[#./]group$/, name: "group_panel", category: "application" },
  { pattern: /^[.#]自訂頭像/, name: "set_sender", category: "application" },

  // === application: janken ===
  { pattern: /^[.#/](猜拳段位|猜拳rank)/, name: "janken_rank", category: "application" },
  {
    pattern: /^[.#/](猜拳(擂台|(大|比)賽)|hold)/,
    name: "janken_challenge",
    category: "application",
  },
  { pattern: /^[.#/](決鬥|duel)/, name: "janken_duel", category: "application" },
  { pattern: /^[.#/](猜拳)/, name: "janken_play", category: "application" },

  // === application: race ===
  { pattern: /^[.#/]賽跑下注\s*\d/, name: "race_bet", category: "application" },
  { pattern: /^[.#/](賽跑紀錄)$/i, name: "race_history", category: "application" },
  { pattern: /^[.#/](賽跑)$/i, name: "race_status", category: "application" },

  // === application: market ===
  { pattern: /^[./#](快速轉帳|fastatm)/i, name: "market_fast_transfer", category: "application" },
  { pattern: /^[./#](轉帳|atm)/i, name: "market_transfer", category: "application" },

  // === application: misc ===
  { pattern: /^[.#/](成就|achievement|adv)$/, name: "achievement", category: "application" },
  { pattern: /^[.#/](稱號|title)$/, name: "title", category: "application" },
  { pattern: /^[/.#]兌換\s/, name: "coupon_use", category: "application" },
  { pattern: /^[./#]圖片上傳$/, name: "image_upload", category: "application" },
  {
    pattern: /^[.#/](my[-_]?money|我的錢錢|我的女神石)$/,
    name: "status_godstone",
    category: "application",
  },
  {
    pattern: /^[.#/](my[-_]?character|我的角色|我的角色數量)$/,
    name: "status_character",
    category: "application",
  },
  { pattern: /^[.#/](訂閱兌換|sub-coupon)/, name: "subscribe_coupon", category: "application" },
  { pattern: /^[.#/](訂閱|sub)$/, name: "subscribe_info", category: "application" },
  { pattern: /^[.#/](轉職)$/, name: "job_change", category: "application" },
  { pattern: /^[.#/](我要買月卡)/, name: "subscribe_buy", category: "application" },

  // === general ===
  { pattern: /^[/#.](使用說明|help)$/, name: "help", category: "general" },
  { pattern: /^(\/link|#實用連結|#連結)$/, name: "link", category: "general" },
];

function trackPostback(context: BotContext): void {
  if (!context.event.isPayload) return;

  const action = postbackAction(context.event.payload);
  if (action === null) return;
  umami.track(action, `/bot/postback/${action}`, umami.getSourceData(context));
}

/** The action of a postback; null when its payload is not JSON or names none. */
function postbackAction(payload: string | null): string | null {
  try {
    const { action } = fieldsOf(JSON.parse(String(payload)));
    return typeof action === "string" && action !== "" ? action : null;
  } catch {
    return null;
  }
}

function trackTextCommand(context: BotContext): void {
  if (!context.event.isText) return;

  const { text } = context.event.message;
  const command = commandMap.find(({ pattern }) => pattern.test(text));
  if (!command) return;
  const { name, category } = command;
  umami.track(name, `/bot/${category}/${name}`, umami.getSourceData(context));
}

export function umamiTrack(context: BotContext, props: { next?: unknown }): unknown {
  trackPostback(context);
  trackTextCommand(context);
  return props.next;
}
