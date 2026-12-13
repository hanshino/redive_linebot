import type { TodayPayload } from "@/types/api";
import { monthCells } from "@/lib/stamps";

// 把 /api/me/today 攤成小票上的一行一行。規則見 docs/plans/page-map.md 第 1 項：
// 只列「今天跟我有關、而且還能做」的事；有截止時間的排前面；深夜只留今天會過期的事。

export type ItemTone = "todo" | "new" | "done";
export type ItemAction = { kind: "link"; to: string } | { kind: "protect" } | { kind: "stamps" };

export interface TicketItem {
  key: string;
  tone: ItemTone;
  label: string;
  sub?: string;
  value?: string;
  /** ISO；有的話 value 換成倒數 */
  deadline?: string;
  action?: ItemAction;
  /** 補簽這類順手事：不算進「還剩幾件」，也不擋完售 */
  optional?: boolean;
}

const NIGHT_HOUR = 22;

/** 只有真的快到了（≥ 70%）才算「快解鎖」，不然點單和側欄會被成就塞滿 */
export const isNear = (a: { current: number; target: number }) =>
  a.target > 0 && a.current / a.target >= 0.7;

export function taipeiHour(now: Date) {
  return (
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Taipei",
        hour: "2-digit",
        hour12: false,
      }).format(now)
    ) % 24
  );
}

export function buildItems(t: TodayPayload, now: Date): TicketItem[] {
  const hour = taipeiHour(now);
  const night = hour >= NIGHT_HOUR;
  const todo: TicketItem[] = [];
  const fresh: TicketItem[] = [];
  const done: TicketItem[] = [];

  const s = t.signin;
  if (s) {
    if (s.entries.some(e => e.date === s.today))
      done.push({ key: "signin", tone: "done", label: "每日簽到" });
    else
      todo.push({
        key: "signin",
        tone: "todo",
        label: "每日簽到",
        sub: night
          ? `今天只剩 ${24 - hour} 小時，到群組輸入 #抽`
          : "到群組輸入 #抽，順便抽今天的轉蛋",
        value: "#抽",
      });
  }

  const r = t.race;
  if (r?.bettingEndsAt && new Date(r.bettingEndsAt) > now) {
    if (r.hasBet) done.push({ key: "race", tone: "done", label: "蘭德索爾盃" });
    else
      todo.push({
        key: "race",
        tone: "todo",
        label: "蘭德索爾盃",
        sub: `第 ${r.id} 屆，還沒下注`,
        deadline: r.bettingEndsAt,
        action: { kind: "link", to: "/race" },
      });
  }

  const b = t.worldBoss;
  if (b?.seasonActive) {
    if (b.remainingAttacks > 0)
      todo.push({
        key: "boss",
        tone: "todo",
        label: "世界王出刀",
        sub: [
          b.round != null && `第 ${b.round} 輪`,
          b.hpPercent != null && `全服剩 ${b.hpPercent}%`,
        ]
          .filter(Boolean)
          .join("，"),
        value: `剩 ${b.remainingAttacks} 刀`,
        action: { kind: "link", to: "/worldboss" },
      });
    else done.push({ key: "boss", tone: "done", label: "世界王出刀" });
  }

  const w = t.weather;
  if (w?.category === "debuff" && w.protection.available) {
    if (w.protection.purchased) done.push({ key: "weather", tone: "done", label: "天氣防護" });
    else if (w.purchaseEnabled)
      todo.push({
        key: "weather",
        tone: "todo",
        label: "今日天氣減益",
        sub: w.suggestProtection ? `${w.name}，你今天話多，建議買防護` : w.name,
        value: w.protection.price != null ? `◆${w.protection.price} 防護` : "防護",
        action: { kind: "protect" },
      });
  }

  const j = t.janken;
  if (j?.status === "completed")
    done.push({
      key: "janken",
      tone: "done",
      label: "猜拳自動對戰",
      value: j.won == null ? "完成" : j.won ? "勝" : "敗",
    });
  else if (j?.status === "bye")
    done.push({ key: "janken", tone: "done", label: "猜拳自動對戰", value: "輪空" });

  if (!night) {
    const missed = s ? monthCells(s).filter(c => c.status === "missed") : [];
    if (s && missed.length > 0)
      todo.push({
        key: "makeup",
        tone: "todo",
        optional: true,
        label: "補簽",
        sub:
          missed.length === 1
            ? `${Number(missed[0].date.slice(5, 7))}/${missed[0].day} 沒簽到`
            : `本月 ${missed.length} 天沒簽到`,
        value: `◆${s.makeupCost.toLocaleString()}`,
        action: { kind: "stamps" },
      });

    for (const tr of t.market?.trades ?? [])
      fresh.push({
        key: `trade-${tr.listingId}`,
        tone: "new",
        label: tr.orderType === "sell" ? "你的掛單成交了" : "你的收購單成交了",
        sub: `${tr.itemName}${tr.orderType === "sell" ? " 賣出，入帳" : " 收購成功，花費"} ◆${tr.price.toLocaleString()}`,
        value: "查看",
        action: { kind: "link", to: "/trade/my-listings" },
      });

    for (const a of (t.nearAchievements ?? []).filter(isNear))
      fresh.push({
        key: `ach-${a.key}`,
        tone: "new",
        label: `「${a.name}」快解鎖`,
        sub: `還差 ${(a.target - a.current).toLocaleString()}`,
        value: `${Math.min(99, Math.floor((a.current / a.target) * 100))}%`,
        action: { kind: "link", to: "/bag?tab=achievements" },
      });
  }

  // 有截止時間的先、越早截止越前面；其餘維持上面的順序（sort 是穩定的）
  // 用字串比較，不用 localeCompare（ICU 會把 "~" 排在數字前面）
  const dl = (i: TicketItem) => i.deadline ?? "~";
  todo.sort((x, y) => (dl(x) < dl(y) ? -1 : dl(x) > dl(y) ? 1 : 0));
  return [...todo.filter(i => !i.optional), ...todo.filter(i => i.optional), ...fresh, ...done];
}

/** 剩餘毫秒 → "1:02:03" / "12:34" */
export function formatLeft(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
