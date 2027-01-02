// 女神石帳本 as its owner reads it: month by month, each 分錄 with a name a player understands.
// Read-only; everything that moves 女神石 is in ./StoneLedgerService.
import moment from "moment";
import * as GachaPool from "../../model/gacha/GachaPool";
import * as PublicMarket from "../../model/market/PublicMarket";
import * as LedgerModel from "../../model/stone/StoneLedger";
import type { EntryQuery, EntryRow } from "../../model/stone/StoneLedger";
import * as StoneLedgerService from "./StoneLedgerService";
import type { StoneKind } from "./StoneLedgerService";

const PAGE_SIZE = 50;
const MONTH = "YYYY-MM";

// In the order the page lists them.
const CATEGORIES = {
  gacha: "轉蛋",
  character: "角色",
  janken: "猜拳",
  race: "賽跑",
  worldboss: "世界王",
  market: "交易",
  transfer: "轉帳",
  daily: "每日",
  achievement: "成就",
  other: "其他",
} as const;

export type Category = keyof typeof CATEGORIES;

/** What a 分錄's ref names, when the player would recognise it. */
type Detail = "character" | "listing" | "date" | "text";

interface KindView {
  title: string;
  category: Category;
  detail?: Detail;
}

const KIND_VIEWS: Record<StoneKind, KindView> = {
  gacha_pickup_cost: { title: "消耗抽", category: "gacha" },
  gacha_ensure_cost: { title: "保證抽", category: "gacha" },
  gacha_europe_cost: { title: "歐洲抽", category: "gacha" },
  gacha_repeat_reward: { title: "抽到重複角色", category: "gacha" },
  rank_up: { title: "角色升星", category: "character" },
  god_stone_shop_exchange: { title: "商店換角色", category: "character", detail: "character" },
  race_bet: { title: "賽跑下注", category: "race" },
  race_refund: { title: "賽跑退還下注", category: "race" },
  race_payout: { title: "賽跑彩金", category: "race" },
  janken_bet_escrow: { title: "猜拳押注", category: "janken" },
  janken_bet_escrow_rollback: { title: "猜拳退還押注", category: "janken" },
  janken_bet_timeout_refund: { title: "猜拳逾時退還押注", category: "janken" },
  janken_bounty_claim: { title: "猜拳懸賞", category: "janken" },
  janken_auto_bet: { title: "自動猜拳押注", category: "janken" },
  janken_bet_refund: { title: "猜拳退還押注", category: "janken" },
  janken_bet_win: { title: "猜拳贏得押注", category: "janken" },
  janken_daily_rank_reward: { title: "猜拳每日排名獎勵", category: "janken" },
  janken_season_end_reward: { title: "猜拳賽季獎勵", category: "janken" },
  public_market_buy_order_reserve: { title: "收購單預付", category: "market", detail: "listing" },
  public_market_buy_order_refund_cancel: {
    title: "取消收購退還",
    category: "market",
    detail: "listing",
  },
  public_market_buy_order_refund_buyer_owned: {
    title: "收購單失效退還",
    category: "market",
    detail: "listing",
  },
  public_market_buy_order_payout: { title: "賣給收購單", category: "market", detail: "listing" },
  public_market_buy: { title: "市場買進", category: "market", detail: "listing" },
  public_market_sell: { title: "市場賣出", category: "market", detail: "listing" },
  private_market_buy: { title: "私人交易買進", category: "market" },
  private_market_sell: { title: "私人交易賣出", category: "market" },
  atm_transfer: { title: "轉帳", category: "transfer" },
  daily_quest: { title: "每日任務", category: "daily" },
  daily_quest_weekly: { title: "每週任務", category: "daily" },
  daily_ration: { title: "訂閱每日禮物", category: "daily" },
  signin_makeup: { title: "補簽", category: "daily", detail: "date" },
  alchemy_mist: { title: "鍊金霧", category: "daily" },
  weather_protection: { title: "天氣防護", category: "daily" },
  achievement_reward: { title: "成就獎勵", category: "achievement" },
  worldboss_season_reward: { title: "世界王賽季獎勵", category: "worldboss" },
  worldboss_raid_reward: { title: "世界王獎勵", category: "worldboss" },
  coupon: { title: "兌換碼", category: "other", detail: "text" },
  buy_month_card: { title: "買月卡", category: "other" },
};

const VIEWS: ReadonlyMap<string, KindView> = new Map(Object.entries(KIND_VIEWS));

export interface StatementMonth {
  /** YYYY-MM */
  month: string;
  income: number;
  spent: number;
  /** the 餘額 at the end of the month */
  balance: number;
}

export interface Overview {
  balance: number;
  /** Every month from the first 分錄 to now, oldest first; empty when there is none. */
  months: StatementMonth[];
}

export interface CategoryNet {
  key: Category;
  label: string;
  net: number;
}

export interface StatementEntry {
  id: string;
  title: string;
  detail: string | null;
  amount: number;
  balanceAfter: number;
  at: string;
}

export interface EntryPage {
  entries: StatementEntry[];
  /** Pass as `before` for the next page; null on the last one. */
  next: string | null;
}

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && Object.hasOwn(CATEGORIES, value);
}

function rangeOf(month: string): { start: Date; end: Date } {
  const start = moment(`${month}-01 00:00:00+08:00`).utcOffset(8);
  return { start: start.toDate(), end: start.clone().add(1, "month").toDate() };
}

/** 種類 the ledger no longer writes, the pre-2022 rows among them, count as 其他. */
function categoryOf(kind: string): Category {
  return VIEWS.get(kind)?.category ?? "other";
}

export async function overview(userId: string): Promise<Overview> {
  const [balance, flows] = await Promise.all([
    StoneLedgerService.getBalance(userId),
    LedgerModel.flowByMonth(userId),
  ]);
  const [first] = flows;
  if (!first) return { balance, months: [] };

  const byMonth = new Map(flows.map(flow => [flow.month, flow]));
  const months: StatementMonth[] = [];
  const last = moment().utcOffset(8).format(MONTH);
  let running = 0;
  // A month without a 分錄 is listed too, so the months are evenly spaced in time.
  for (const at = moment.utc(first.month, MONTH); at.format(MONTH) <= last; at.add(1, "month")) {
    const month = at.format(MONTH);
    const flow = byMonth.get(month);
    const income = Number(flow?.income ?? 0);
    const spent = Number(flow?.spent ?? 0);
    running += income - spent;
    months.push({ month, income, spent, balance: running });
  }
  return { balance, months };
}

/** What each category added up to in a month. */
export async function categoriesOf(userId: string, month: string): Promise<CategoryNet[]> {
  const nets = new Map<Category, number>();
  for (const { kind, amount } of await LedgerModel.sumByKind(userId, rangeOf(month))) {
    const key = categoryOf(kind);
    nets.set(key, (nets.get(key) ?? 0) + Number(amount));
  }
  const all = Object.entries(CATEGORIES) as [Category, string][];
  return all.flatMap(([key, label]) => {
    const net = nets.get(key);
    return net === undefined ? [] : [{ key, label, net }];
  });
}

function kindsOf(category: Category): EntryQuery["kinds"] {
  // 其他 takes in 種類 this file does not know, so it is "none of the rest".
  const except = category === "other";
  const list = [...VIEWS]
    .filter(([, view]) => (view.category === category) !== except)
    .map(([kind]) => kind);
  return { list, except };
}

/** The numeric refs of the rows whose 種類 has this kind of detail. */
function refsOf(rows: readonly EntryRow[], detail: Detail): number[] {
  const refs = rows
    .filter(row => VIEWS.get(row.kind)?.detail === detail)
    .map(row => Number(row.ref))
    .filter(Number.isSafeInteger);
  return [...new Set(refs)];
}

type Names = ReadonlyMap<string, string | null>;

const namesById = (rows: readonly { id: number | string; name: string | null }[]): Names =>
  new Map(rows.map(({ id, name }) => [String(id), name]));

/** An old note without the bookkeeping tag some of them end in, e.g. "成就獎勵 [backfill-…]". */
function oldTitle(note: string | null): string {
  const text = (note ?? "").replace(/\s*\[[^\]]*\]$/, "").replace(/^樂透:.*/, "樂透");
  return text === "" ? "早期紀錄" : text;
}

function titleOf(row: EntryRow): string {
  if (row.kind === "atm_transfer") return row.amount < 0 ? "轉帳給別人" : "收到轉帳";
  return VIEWS.get(row.kind)?.title ?? oldTitle(row.note);
}

export async function listEntries(
  userId: string,
  { month, category, before }: { month: string; category?: Category; before?: string }
): Promise<EntryPage> {
  const rows = await LedgerModel.listEntries(userId, {
    ...rangeOf(month),
    kinds: category && kindsOf(category),
    before,
    // One more than a page shows whether another follows.
    limit: PAGE_SIZE + 1,
  });
  const page = rows.slice(0, PAGE_SIZE);
  const [characters, listings] = await Promise.all([
    GachaPool.listNames(refsOf(page, "character")).then(namesById),
    PublicMarket.listCharacterNames(refsOf(page, "listing")).then(namesById),
  ]);

  const detailOf = ({ kind, ref }: EntryRow): string | null => {
    if (ref === null) return null;
    switch (VIEWS.get(kind)?.detail) {
      case "character":
        return characters.get(ref) ?? null;
      case "listing":
        return listings.get(ref) ?? null;
      case "date":
        return moment.utc(ref, "YYYY-MM-DD", true).isValid() ? moment.utc(ref).format("M/D") : null;
      case "text":
        return ref;
      case undefined:
        return null;
    }
  };

  const entries = page.map(row => ({
    id: String(row.id),
    title: titleOf(row),
    detail: detailOf(row),
    amount: row.amount,
    balanceAfter: Number(row.balance_after),
    at: row.created_at.toISOString(),
  }));
  return { entries, next: rows.length > PAGE_SIZE ? (entries.at(-1)?.id ?? null) : null };
}
