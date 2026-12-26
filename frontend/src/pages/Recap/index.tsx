import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import liff from "@line/liff";
import { motion } from "motion/react";
import { XIcon } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import FullPageLoading from "@/components/FullPageLoading";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import { track } from "@/lib/analytics";
import api from "@/lib/api";
import { signedStones, stones } from "@/lib/format";
import { runLiffAction } from "@/lib/liffAuth";
import { cn } from "@/lib/utils";
import ArtSlot from "@/components/ArtSlot";
import type { Recap, RecapHighlightKey } from "@/types/api";

// 年度回顧：限時動態式，一張卡一個主題，點右邊下一張、左邊上一張。
// 數字全部來自後端預先算好的 payload；這裡只決定怎麼說。
// 文案裡的 2026 迷因（那桌、ㄅ級分、YBSG、尬電、牛肉麵、蹲、嘟嘟嘟、留友看、金色記憶球）都集中在這個檔案，過氣了改這裡就好。

const TONE = {
  milk: "bg-background text-foreground",
  custard: "bg-custard text-on-custard",
  stage: "bg-stage text-stage-foreground",
} as const;

// 「你去坐○○那桌」：百分位最高的那一項決定坐哪桌
const TABLE: Record<RecapHighlightKey, string> = {
  chat: "話最多",
  gacha: "抽不停",
  janken: "拳頭硬",
  signin: "天天蹲",
  achievements: "高級大人",
  race: "賭神",
};

const CHOICE = { rock: "石頭", paper: "布", scissors: "剪刀" } as const;

const n = (v: number) => v.toLocaleString();

// 404 = 這個人今年沒有回顧，不是錯誤
const fetchRecap = () =>
  api
    .get<Recap>("/api/me/recap")
    .then(r => r.data)
    .catch(e => (e.response?.status === 404 ? null : Promise.reject(e)));

// 本機用 /recap?demo 看版面，不用先跑建置腳本；正式版整段會被拿掉
const DEMO: Recap | null = import.meta.env.DEV
  ? {
      year: 2026,
      chat: {
        messages: 12480,
        activeDays: 188,
        longestStreak: 41,
        peakDate: "2026-08-17",
        peakMessages: 312,
        percentile: 92,
        lateNights: 9,
      },
      keywords: [
        { keyword: "布丁", count: 412 },
        { keyword: "抽卡", count: 288 },
        { keyword: "睡覺", count: 201 },
        { keyword: "好耶", count: 176 },
        { keyword: "加班", count: 143 },
      ],
      gacha: {
        pulls: 2340,
        rainbow: 78,
        rainbowRate: 0.0333,
        percentile: 80,
        luckPercentile: 93,
        favorite: { name: "可可蘿", image: "", count: 6 },
      },
      janken: {
        matches: 128,
        wins: 69,
        loses: 38,
        draws: 21,
        maxStreak: 7,
        favoriteChoice: "paper",
        nemesis: { name: "小明", matches: 23 },
        percentile: 64,
      },
      signin: { days: 301, makeup: 4, percentile: 88 },
      achievements: {
        unlocked: 23,
        rarest: { name: "虛空凝視者", icon: "", owners: 12 },
        percentile: 70,
      },
      prestige: { count: 2 },
      race: { bets: 14, hits: 3, maxPayout: 23468, net: -4200, percentile: 55 },
      highlight: { key: "chat", percentile: 92 },
    }
  : null;

function Big({
  lead,
  value,
  unit,
  note,
}: {
  lead: string;
  value: number;
  unit: string;
  note?: string | false;
}) {
  const aside = value === 67 ? "阿公 67" : note;
  return (
    <div className="mt-4 grid gap-1">
      <p className="text-lg">{lead}</p>
      <p className="flex flex-wrap items-baseline gap-x-2 font-heading font-black">
        <span className="text-[clamp(3.5rem,21vw,5.25rem)] leading-none tabular-nums">
          {n(value)}
        </span>
        <span className="text-2xl">{unit}</span>
        {aside && <span className="text-lg text-cherry">{aside}</span>}
      </p>
    </div>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1 rounded-[18px] border-2 border-caramel-soft bg-card p-3.5 text-card-foreground">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="truncate font-heading text-[1.75rem] leading-tight font-black tabular-nums">
        {children}
      </p>
    </div>
  );
}

function Row({ label, children, end }: { label: string; children: ReactNode; end: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[20px] border-2 border-caramel bg-card p-4 text-card-foreground">
      <div className="min-w-0">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className="truncate font-heading text-[1.75rem] leading-tight font-black">{children}</p>
      </div>
      <p className="shrink-0 font-heading text-[1.375rem] font-black tabular-nums">{end}</p>
    </div>
  );
}

function Seal({
  tilt = -9,
  className,
  children,
}: {
  tilt?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{ "--stamp-rot": `${tilt}deg`, transform: `rotate(${tilt}deg)` } as CSSProperties}
      className={cn(
        "grid size-36 shrink-0 place-content-center justify-items-center gap-0.5 rounded-full border-[6px] border-double border-cherry text-center font-heading font-black text-cherry motion-safe:animate-stamp motion-reduce:animate-stamp-fade",
        className
      )}
    >
      {children}
    </div>
  );
}

// 贏過一半以上的人才蓋章；前 10% 直接給ㄅ級分
function Beat({ p, what = "", top = "ㄅ級分" }: { p?: number; what?: string; top?: string }) {
  if (p === undefined || p < 50) return null;
  return (
    <Seal className="ml-auto">
      {p >= 90 ? (
        <>
          <span className="text-[2rem] leading-none">{top}</span>
          <span className="text-sm">
            {what}贏過 {p}%
          </span>
        </>
      ) : (
        <>
          <span className="leading-none">{what}贏過</span>
          <span className="text-[2.5rem] leading-none tabular-nums">{p}%</span>
          <span className="leading-none">的玩家</span>
        </>
      )}
    </Seal>
  );
}

const Foot = ({ since, children }: { since?: string | false; children?: ReactNode }) => (
  <div className="mt-auto flex items-end justify-between gap-4">
    <p className="text-xs">{since}</p>
    {children}
  </div>
);

const peakDay = (d: string) => `${+d.slice(5, 7)} 月 ${+d.slice(8, 10)} 日`;

interface Card {
  key: string;
  label: string;
  tone: keyof typeof TONE;
  body: ReactNode;
}

function buildCards(
  r: Recap,
  act: { next: () => void; restart: () => void; share?: () => void }
): Card[] {
  // 各系統今年才陸續上線，2026 的回顧要標資料從哪天起算
  const first = r.year === 2026;
  const { chat, keywords, gacha, janken, signin, achievements, prestige, race } = r;
  const cards: (Card | undefined | false)[] = [
    {
      key: "cover",
      label: "布丁機器人",
      tone: "custard",
      body: (
        <>
          <div className="flex flex-1 flex-col justify-center gap-2">
            <p className="font-heading text-[8rem] leading-none font-black tracking-tight tabular-nums">
              {r.year}
            </p>
            <h1 className="font-heading text-[2.75rem] leading-tight font-black">年度回顧</h1>
            <Seal tilt={10} className="mt-8 self-end">
              <span className="text-3xl leading-tight">布丁屋</span>
              <span className="text-sm">年度結算</span>
            </Seal>
          </div>
          <Button size="lg" onClick={act.next}>
            翻開
          </Button>
        </>
      ),
    },
    chat && {
      key: "chat",
      label: "聊天",
      tone: "milk",
      body: (
        <>
          <Big lead="這一年你說了" value={chat.messages} unit="則" />
          <div className="grid grid-cols-2 gap-3">
            <Tile label="活躍">{chat.activeDays} 天</Tile>
            <Tile label="最長連續">{chat.longestStreak} 天</Tile>
          </div>
          <Row label="最嗨的一天" end={`${n(chat.peakMessages)} 則`}>
            {peakDay(chat.peakDate)}
          </Row>
          {!!chat.lateNights && (
            <Row label={first ? "凌晨 4 點的牛肉麵 · 11 月中起" : "凌晨 4 點的牛肉麵"} end="">
              {chat.lateNights} 天還醒著
            </Row>
          )}
          <Foot since={first && "5 月起"}>
            <Beat p={chat.percentile} />
          </Foot>
        </>
      ),
    },
    !!keywords?.length && {
      key: "keywords",
      label: "口頭禪",
      tone: "stage",
      body: (
        <>
          <h1 className="mt-4 font-heading text-[2.5rem] leading-tight font-black">你最常說</h1>
          <ol className="grid gap-1 rounded-b-lg border-t-[3px] border-dashed border-caramel bg-card p-4 pb-2 text-card-foreground shadow-slip">
            {keywords.map((k, i) => (
              <li
                key={k.keyword}
                className={cn("flex min-h-14 items-center gap-3 rounded-xl px-3", !i && "bg-slot")}
              >
                <span
                  className={cn(
                    "w-6 font-heading text-lg font-black",
                    i ? "text-muted-foreground" : "text-cherry"
                  )}
                >
                  {i + 1}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate font-heading font-black",
                    i ? "text-[1.375rem]" : "text-3xl"
                  )}
                >
                  {k.keyword}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">{n(k.count)} 次</span>
              </li>
            ))}
          </ol>
          <Foot since={first && "9 月 15 日起"} />
        </>
      ),
    },
    gacha && {
      key: "gacha",
      label: "轉蛋",
      tone: "milk",
      body: (
        <>
          <Big lead="這一年你抽了" value={gacha.pulls} unit="抽" />
          <div className="grid grid-cols-2 gap-3">
            <Tile label="彩">{n(gacha.rainbow)} 隻</Tile>
            <Tile label="出彩率">{(gacha.rainbowRate * 100).toFixed(1)}%</Tile>
          </div>
          {gacha.favorite && (
            <div className="flex items-center gap-4 rounded-[20px] border-2 border-caramel bg-card p-4 text-card-foreground">
              <img
                src={gacha.favorite.image}
                alt=""
                className="size-18 shrink-0 rounded-full bg-muted object-cover data-broken:invisible"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-muted-foreground">最常來找你</p>
                <p className="truncate font-heading text-[1.75rem] leading-tight font-black">
                  {gacha.favorite.name}
                </p>
              </div>
              <p className="shrink-0 font-heading text-[1.375rem] font-black tabular-nums">
                {gacha.favorite.count} 次
              </p>
            </div>
          )}
          <Foot>
            {gacha.luckPercentile === undefined ? (
              <Beat p={gacha.percentile} />
            ) : (
              <Beat p={gacha.luckPercentile} what="歐氣" top="YBSG" />
            )}
          </Foot>
        </>
      ),
    },
    janken && {
      key: "janken",
      label: "猜拳",
      tone: "custard",
      body: (
        <>
          <Big
            lead="這一年你出拳"
            value={janken.matches}
            unit="場"
            note={janken.loses > janken.wins && "尬電"}
          />
          <div className="grid gap-2">
            <div
              role="img"
              aria-label={`${janken.wins} 勝 ${janken.draws} 平 ${janken.loses} 敗`}
              className="flex h-5 overflow-hidden rounded-full border-2 border-on-custard bg-card"
            >
              <div
                className="bg-on-custard"
                style={{ width: `${(janken.wins / janken.matches) * 100}%` }}
              />
              <div
                className="bg-caramel-soft"
                style={{ width: `${(janken.draws / janken.matches) * 100}%` }}
              />
            </div>
            <div aria-hidden="true" className="flex justify-between text-sm font-bold">
              <span>{janken.wins} 勝</span>
              <span>{janken.draws} 平</span>
              <span>{janken.loses} 敗</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {janken.favoriteChoice && <Tile label="最愛出">{CHOICE[janken.favoriteChoice]}</Tile>}
            <Tile label="最長連勝">{janken.maxStreak} 場</Tile>
          </div>
          {janken.nemesis?.name && (
            <div className="flex items-center justify-between gap-4 rounded-[20px] bg-stage p-4 text-stage-foreground">
              <div className="min-w-0">
                <p className="text-[13px]">宿敵</p>
                <p className="truncate font-heading text-[1.75rem] leading-tight font-black">
                  {janken.nemesis.name}
                </p>
                <p className="text-sm">他很壞嘟嘟嘟</p>
              </div>
              <p className="shrink-0 font-heading text-[1.375rem] font-black tabular-nums">
                {janken.nemesis.matches} 場
              </p>
            </div>
          )}
        </>
      ),
    },
    signin && {
      key: "signin",
      label: "簽到",
      tone: "milk",
      body: (
        <>
          <Big lead="你在布丁屋蹲了" value={signin.days} unit="天" />
          {signin.makeup > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <Tile label="補簽">{signin.makeup} 次</Tile>
            </div>
          )}
          <Foot>
            <Beat p={signin.percentile} />
          </Foot>
        </>
      ),
    },
    achievements && {
      key: "achievements",
      label: "成就",
      tone: "milk",
      body: (
        <>
          <Big lead="這一年你解鎖了" value={achievements.unlocked} unit="個成就" />
          {achievements.rarest && (
            <Row label="最稀有" end={`${n(achievements.rarest.owners)} 人有`}>
              {achievements.rarest.name}
            </Row>
          )}
          {prestige && (
            <div className="grid grid-cols-2 gap-3">
              <Tile label="轉生">{prestige.count} 次</Tile>
            </div>
          )}
          <Foot>
            <Beat p={achievements.percentile} />
          </Foot>
        </>
      ),
    },
    race && {
      key: "race",
      label: "賽馬",
      tone: "custard",
      body: (
        <>
          <Big lead="這一年你下注" value={race.bets} unit="次" />
          <div className="grid grid-cols-2 gap-3">
            <Tile label="命中">{race.hits} 次</Tile>
            <Tile label="最大派彩">{stones(race.maxPayout)}</Tile>
          </div>
          <Row label="總收支" end={race.net < 0 && "尬電"}>
            {signedStones(race.net)}
          </Row>
        </>
      ),
    },
    {
      key: "summary",
      label: "金色記憶球",
      tone: "milk",
      body: (
        <>
          <ul className="grid grid-cols-3 gap-x-1 gap-y-4 rounded-[20px] border-2 border-caramel bg-card px-3 py-5">
            {(
              [
                ["聊天", chat?.messages],
                ["轉蛋", gacha?.pulls],
                ["猜拳", janken?.matches],
                ["簽到", signin?.days],
                ["成就", achievements?.unlocked],
                ["賽馬", race?.bets],
              ] as const
            )
              .filter(([, v]) => v !== undefined)
              .map(([label, v], i) => (
                <li key={label} className="grid justify-items-center gap-1.5">
                  <Seal
                    tilt={[-8, 6, -4, 9, -6, 5][i]}
                    className={cn("size-22", n(v!).length > 5 ? "text-[17px]" : "text-[22px]")}
                  >
                    <span className="tabular-nums">{n(v!)}</span>
                  </Seal>
                  <span className="text-[13px] font-bold">{label}</span>
                </li>
              ))}
          </ul>
          <div className="grid flex-1 place-content-center justify-items-center gap-1 text-center">
            <p className="text-muted-foreground">你去坐</p>
            <h1 className="font-heading text-[3.25rem] leading-tight font-black text-cherry">
              {TABLE[r.highlight.key]}那桌
            </h1>
          </div>
          <div className="grid gap-3">
            {act.share && (
              <Button size="lg" onClick={act.share}>
                留友看
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={act.restart}>
              再看一次
            </Button>
          </div>
        </>
      ),
    },
  ];
  return cards.filter((c): c is Card => !!c);
}

// 使用者自己按下才分享，所以卡片上可以有他的數字；收到的人點進來看到的是自己的回顧
function share(r: Recap) {
  const lines = [
    r.chat && `聊天 ${n(r.chat.messages)} 則`,
    r.gacha && `轉蛋 ${n(r.gacha.pulls)} 抽`,
    r.janken && `猜拳 ${n(r.janken.matches)} 場`,
    r.signin && `簽到 ${n(r.signin.days)} 天`,
  ].filter((l): l is string => !!l);
  const message = {
    type: "flex",
    altText: `${r.year} 年度回顧`,
    contents: {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "lg",
        spacing: "sm",
        contents: [
          { type: "text", text: `${r.year} 年度回顧`, size: "sm", color: "#7A5A3E" },
          {
            type: "text",
            text: `我坐${TABLE[r.highlight.key]}那桌`,
            weight: "bold",
            size: "xl",
            color: "#C81E3A",
            wrap: true,
          },
          ...lines.map(text => ({ type: "text", text, size: "sm", color: "#3B1E0C" })),
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "md",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#C81E3A",
            height: "sm",
            action: {
              type: "uri",
              label: "看我的回顧",
              uri: `https://liff.line.me/${liff.id}/recap`,
            },
          },
        ],
      },
    },
  };
  return runLiffAction(async () => {
    const result = await liff.shareTargetPicker([message] as Parameters<
      typeof liff.shareTargetPicker
    >[0]);
    // 沒選人就關掉時沒有結果
    if (result) track("recap_share");
    return result;
  });
}

function Story({
  recap,
  canShare,
  start = 0,
}: {
  recap: Recap;
  canShare: boolean;
  start?: number;
}) {
  const [i, setI] = useState(start);
  const cards = buildCards(recap, {
    next: () => go(1),
    restart: () => setI(0),
    share: canShare ? () => void share(recap) : undefined,
  });
  const last = cards.length - 1;
  const go = (d: number) => setI(v => Math.min(last, Math.max(0, v + d)));
  const card = cards[i];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI(v => Math.min(last, v + 1));
      if (e.key === "ArrowLeft") setI(v => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  const zone =
    "absolute inset-y-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset";

  return (
    <div
      className={cn(
        "fixed inset-0 overflow-hidden transition-colors duration-300",
        TONE[card.tone]
      )}
    >
      <div className="relative mx-auto flex h-full max-w-md flex-col gap-5 px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          aria-label="上一張"
          disabled={i === 0}
          onClick={() => go(-1)}
          className={cn(zone, "left-0 w-1/3")}
        />
        <button
          type="button"
          aria-label="下一張"
          disabled={i === last}
          onClick={() => go(1)}
          className={cn(zone, "right-0 w-2/3")}
        />
        <header className="pointer-events-none relative grid gap-2">
          <ol aria-label={`第 ${i + 1} 張，共 ${cards.length} 張`} className="flex gap-1">
            {cards.map((c, k) => (
              <li
                key={c.key}
                className={cn("h-1 flex-1 rounded-full bg-current", k > i && "opacity-25")}
              />
            ))}
          </ol>
          <div className="flex items-center justify-between text-sm font-bold">
            <span>{card.label}</span>
            <span className="flex items-center gap-1 tabular-nums">
              {recap.year}
              <Link
                to="/"
                aria-label="關閉"
                className="pointer-events-auto -mr-3 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <XIcon aria-hidden="true" className="size-5" />
              </Link>
            </span>
          </div>
        </header>
        <motion.div
          key={card.key}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="pointer-events-none relative flex min-h-0 flex-1 flex-col gap-5 [&_button]:pointer-events-auto"
        >
          {card.body}
        </motion.div>
      </div>
    </div>
  );
}

export default function RecapPage() {
  const { ready, loggedIn } = useLiff();
  const [params] = useSearchParams();
  const demo = params.has("demo") ? DEMO : null;
  const recap = useApiData(fetchRecap, loggedIn && !demo, [loggedIn]);
  const [canShare] = useState(() => {
    try {
      return liff.isApiAvailable("shareTargetPicker");
    } catch {
      return false; // SDK 還沒初始化（不在 LINE 裡）
    }
  });

  useEffect(() => {
    document.title = "年度回顧";
  }, []);

  // /recap?demo=3 直接開在第 4 張
  if (demo) return <Story recap={demo} canShare start={Number(params.get("demo")) || 0} />;
  if (!ready || recap.loading) return <FullPageLoading />;
  if (!loggedIn) return <AccessDenied title="登入後就能看到你的年度回顧" />;
  if (recap.error) return <LoadError message="回顧載入失敗。" onRetry={recap.reload} />;
  if (!recap.data) {
    return (
      <div className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-background p-6 text-center">
        <ArtSlot name="miyakoOven" label={false} className="h-48 w-auto bg-transparent" />
        <h1 className="font-heading text-2xl font-black">你的回顧還沒出爐</h1>
        <Button variant="outline" asChild>
          <Link to="/">回到首頁</Link>
        </Button>
      </div>
    );
  }
  return <Story recap={recap.data} canShare={canShare} />;
}
