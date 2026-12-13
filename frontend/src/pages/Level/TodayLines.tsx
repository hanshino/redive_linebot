import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import InfoSheet from "@/components/InfoSheet";
import type { GuildSummary, XpEvent } from "@/types/api";

// 今天的每一句：同一分鐘、同一個群組的話折成一行；點開用小票列出每句經驗怎麼算。

const hm = (iso: string) =>
  new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
const hms = (iso: string) =>
  new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(iso));

interface Fold {
  key: string;
  time: string;
  groupId: string | null;
  events: XpEvent[];
}

function fold(events: XpEvent[]): Fold[] {
  const out: Fold[] = [];
  for (const e of events) {
    const time = hm(e.ts);
    const last = out[out.length - 1];
    if (last && last.time === time && last.groupId === e.group_id) last.events.push(e);
    else out.push({ key: String(e.id), time, groupId: e.group_id, events: [e] });
  }
  return out;
}

// 手機上 40 幾句會把下面的熱度格推到很遠，先列最近幾筆
const SHOW = 8;

const groupLabel = (id: string | null, names: Map<string, string>) =>
  id ? (names.get(id) ?? "已離開的群組") : "群組";

export default function TodayLines({
  events,
  guilds,
}: {
  events: XpEvent[];
  guilds: GuildSummary[];
}) {
  const [open, setOpen] = useState<Fold | null>(null);
  const [all, setAll] = useState(false);
  const names = new Map(guilds.map(g => [g.groupId, g.groupName]));
  const folds = fold(events);
  const shown = all ? folds : folds.slice(0, SHOW);

  return (
    <section aria-labelledby="lines-h" className="rounded-3xl bg-card p-4 text-card-foreground">
      <h2 id="lines-h" className="mb-1 font-heading font-black">
        今天的每一句
      </h2>
      {folds.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">今天還沒說話。</p>
      ) : (
        <ul className="divide-y divide-caramel-soft/60">
          {shown.map(f => {
            const eff = f.events.reduce((s, e) => s + e.effective_exp, 0);
            return (
              <li key={f.key}>
                <button
                  type="button"
                  onClick={() => setOpen(f)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-lg px-1 text-left text-sm transition-colors hover:bg-slot/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-slot"
                >
                  <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{f.time}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {groupLabel(f.groupId, names)}
                    {f.events.length > 1 && (
                      <span className="text-muted-foreground"> ×{f.events.length} 句</span>
                    )}
                  </span>
                  <span className="font-heading font-bold tabular-nums">+{eff}</span>
                  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {folds.length > SHOW && (
        <button
          type="button"
          onClick={() => setAll(a => !a)}
          className="mt-1 min-h-11 w-full rounded-lg text-sm font-bold text-muted-foreground transition-colors hover:bg-slot/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-slot"
        >
          {all ? "收起來" : `看全部 ${folds.length} 筆`}
        </button>
      )}
      <InfoSheet
        open={open != null}
        onOpenChange={o => !o && setOpen(null)}
        title={open ? `${open.time} ${groupLabel(open.groupId, names)}` : ""}
        description="每一句的經驗怎麼算"
        className="grid gap-3"
      >
        {open?.events.map(e => (
          <Receipt key={e.id} e={e} showTime={open.events.length > 1} />
        ))}
      </InfoSheet>
    </section>
  );
}

type Row = [label: string, value: string, bad?: boolean];

const x = (v: number) => `×${+v.toFixed(2)}`;
// 遞減係數是逐點分段算的，一句話可能橫跨兩階
function tierName(f: number) {
  if (f >= 0.999) return null;
  if (Math.abs(f - 0.3) < 0.002) return "第二階";
  if (f <= 0.031) return "第三階";
  return "跨階";
}

function receiptRows(e: XpEvent) {
  const w = e.weather_protected ? undefined : e.modifiers.weather;
  const eff = (k: string) =>
    typeof w?.effects?.[k] === "number" ? (w.effects[k] as number) : null;
  const raw: Row[] = [];
  const after: Row[] = [];
  const add = (rows: Row[], label: string, v: number | null | undefined) => {
    if (v != null && Math.abs(v - 1) > 0.001) rows.push([label, x(v), v < 1]);
  };
  raw.push(["基礎", String(e.base_xp)]);
  add(raw, "冷卻", e.cooldown_rate);
  add(raw, "群組", e.group_bonus);
  add(raw, "語言天賦", e.blessing1_mult);
  add(raw, w?.name ?? "天氣", eff("raw_xp_mult"));
  // 驚蟄的「久違發言」倍率沒有存欄位，用原始經驗反推
  const expected =
    Math.round(
      (e.base_xp ?? 0) * (e.cooldown_rate ?? 1) * (e.group_bonus ?? 1) * (e.blessing1_mult ?? 1)
    ) * (eff("raw_xp_mult") ?? 1);
  if (expected > 0 && e.raw_exp / expected >= 1.5)
    raw.push(["久違發言", x(Math.round(e.raw_exp / expected))]);
  add(after, "蜜月", e.honeymoon_mult);
  if (e.raw_exp > 0 && e.diminish_factor && tierName(e.diminish_factor))
    after.push([`今日遞減（${tierName(e.diminish_factor)}）`, x(e.diminish_factor), true]);
  add(
    after,
    e.modifiers.active_trial_star ? `★${e.modifiers.active_trial_star} 試煉` : "試煉",
    e.trial_mult
  );
  add(after, "永久加成", e.permanent_mult);
  add(after, "追趕加成", e.modifiers.catchup_mult);
  add(after, w?.name ?? "天氣", eff("effective_xp_mult"));
  return { raw, after, alchemy: Boolean(eff("exp_to_stone_rate")) };
}

function Receipt({ e, showTime }: { e: XpEvent; showTime: boolean }) {
  if (e.base_xp == null)
    return (
      <p className="rounded-xl bg-muted px-3 py-2 text-sm">
        {showTime && `${hms(e.ts)} `}原始 {e.raw_exp}，實得 {e.effective_exp}。這筆早於明細紀錄。
      </p>
    );
  const { raw, after, alchemy } = receiptRows(e);
  const line = ([label, value, bad]: Row) => (
    <div key={label} className="flex justify-between py-1">
      <dt>{label}</dt>
      <dd className={bad ? "font-heading font-bold text-cherry" : "font-heading font-bold"}>
        {value}
      </dd>
    </div>
  );
  return (
    <dl className="rounded-md bg-background px-4 py-3 text-sm shadow-sm">
      {showTime && <p className="mb-1 text-xs text-muted-foreground tabular-nums">{hms(e.ts)}</p>}
      {raw.map(line)}
      <div className="my-1.5 border-t-2 border-dashed border-caramel-soft" />
      {line(["原始經驗", String(e.raw_exp)])}
      {after.map(line)}
      <div className="my-1.5 border-t-2 border-dashed border-caramel-soft" />
      <div className="flex justify-between font-heading text-lg font-black">
        <dt>{alchemy ? "轉成女神石的經驗" : "實得"}</dt>
        <dd className="tabular-nums">{e.effective_exp} XP</dd>
      </div>
    </dl>
  );
}
