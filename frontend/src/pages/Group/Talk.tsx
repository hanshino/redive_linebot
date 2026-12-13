import { useMemo, useState } from "react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import { Face } from "@/pages/Rankings/Podium";
import type { SpeakRankRow } from "@/types/api";
import { ago, frame, get } from "./shared";

// 發言：群組裡誰說最多。左邊是我的那張小票，右邊是全群排行。

const PAGE = 50;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const MEDAL = ["text-medal-1", "text-medal-2", "text-medal-3"];

export default function Talk({ groupId, memberCount }: { groupId: string; memberCount?: number }) {
  const { profile } = useLiff();
  const ranks = useApiData(() => get<SpeakRankRow[]>(`/api/groups/${groupId}/speak-rank`), true, [
    groupId,
  ]);
  const [view, setView] = useState<"in" | "left">("in");
  const [shown, setShown] = useState(PAGE);
  const [now] = useState(() => Date.now());

  const rows = Array.isArray(ranks.data) ? ranks.data : null;
  const { inGroup, left, total } = useMemo(() => {
    const all = rows ?? [];
    const inGroup = all.filter(r => r.status === 1);
    return {
      inGroup,
      left: all.filter(r => r.status !== 1),
      total: inGroup.reduce((s, r) => s + r.speakTimes, 0),
    };
  }, [rows]);

  if (ranks.loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Skeleton className="h-56 rounded-[1.25rem]" />
        <Skeleton className="h-96 rounded-[1.25rem]" />
      </div>
    );
  }
  if (!rows) return <LoadError message="發言紀錄載入失敗。" onRetry={ranks.reload} />;

  const meIdx = inGroup.findIndex(r => r.userId === profile?.userId);
  const me = meIdx >= 0 ? inGroup[meIdx] : null;
  const weekly = inGroup.filter(r => r.lastSpeakTS && now - r.lastSpeakTS < WEEK).length;
  const list = view === "in" ? inGroup : left;

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start">
      <div className="grid gap-4 lg:sticky lg:top-24">
        {me && <MySlip me={me} rank={meIdx + 1} total={total} now={now} />}
        <p className="text-sm text-muted-foreground">
          這群累積 <b className="text-foreground tabular-nums">{total.toLocaleString()}</b> 句，
          {memberCount ? `${memberCount} 人裡` : ""}這週有{" "}
          <b className="text-foreground tabular-nums">{weekly}</b> 人說過話
        </p>
      </div>

      <section aria-labelledby="talk-h" className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="talk-h" className="font-heading text-lg font-black">
            誰說最多
          </h2>
          {left.length > 0 && (
            <FilterChips
              label="顯示誰"
              wrap
              value={view}
              onChange={v => {
                setView(v);
                setShown(PAGE);
              }}
              chips={[
                { key: "in", label: "在群組", count: inGroup.length },
                { key: "left", label: "已離開", count: left.length },
              ]}
            />
          )}
        </div>
        {list.length === 0 ? (
          <p className="rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-6 text-center text-muted-foreground">
            還沒有人說過話
          </p>
        ) : (
          <ol className={cn(frame, "overflow-hidden")}>
            {list.slice(0, shown).map((r, i) => (
              <RankRow
                key={r.userId}
                r={r}
                place={i + 1}
                max={list[0].speakTimes || 1}
                mine={r.userId === profile?.userId}
                left={view === "left"}
                now={now}
              />
            ))}
          </ol>
        )}
        {list.length > shown && (
          <Button
            variant="outline"
            className="justify-self-center"
            onClick={() => setShown(s => s + PAGE)}
          >
            再看 {Math.min(PAGE, list.length - shown)} 人
          </Button>
        )}
      </section>
    </div>
  );
}

function RankRow({
  r,
  place,
  max,
  mine,
  left,
  now,
}: {
  r: SpeakRankRow;
  place: number;
  max: number;
  mine: boolean;
  left: boolean;
  now: number;
}) {
  return (
    <li
      aria-current={mine ? "true" : undefined}
      className={cn(
        "grid min-h-14 grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-dashed border-caramel-soft px-3 py-2 first:border-0",
        mine && "bg-slot"
      )}
    >
      <span
        className={cn(
          "text-center font-heading font-black tabular-nums",
          !left && place <= 3 ? cn("text-lg", MEDAL[place - 1]) : "text-muted-foreground"
        )}
      >
        {left ? "" : place}
      </span>
      <Face src={r.pictureUrl} name={r.displayName} lazy className="size-9 text-sm" />
      <span className="min-w-0">
        <span className={cn("block truncate", mine ? "font-bold" : "font-medium")}>
          {r.displayName}
          {mine && <span className="sr-only">（你）</span>}
        </span>
        {left ? (
          <span className="block text-xs text-muted-foreground">
            {r.leftTS ? `${ago(r.leftTS, now)}離開` : "已離開"}
          </span>
        ) : (
          <span aria-hidden="true" className="mt-1 block h-1.5 rounded-full bg-caramel-soft">
            <span
              className="block h-full rounded-full bg-caramel"
              style={{ width: `${Math.max(2, (r.speakTimes / max) * 100)}%` }}
            />
          </span>
        )}
      </span>
      <span className="text-right font-heading font-bold tabular-nums">
        {r.speakTimes.toLocaleString()}
        <span className="ml-0.5 text-xs font-normal text-muted-foreground">句</span>
      </span>
    </li>
  );
}

// 我的小票：名次、句數、各類訊息
function MySlip({
  me,
  rank,
  total,
  now,
}: {
  me: SpeakRankRow;
  rank: number;
  total: number;
  now: number;
}) {
  const kinds = [
    { label: "文字", n: me.textCnt },
    { label: "貼圖", n: me.stickerCnt },
    { label: "圖片", n: me.imageCnt },
    { label: "影片", n: me.videoCnt },
  ];
  const top = Math.max(1, ...kinds.map(k => k.n));
  const share = total ? Math.round((me.speakTimes / total) * 1000) / 10 : 0;
  return (
    <section
      aria-label="我的發言"
      className="grid gap-3 rounded-[1.25rem] border-2 border-dashed border-caramel bg-slot p-4"
    >
      <p className="font-heading">
        <span className="text-sm text-muted-foreground">你排第</span>
        <b className="mx-1 text-4xl font-black text-cherry tabular-nums">{rank}</b>
        <span className="text-sm text-muted-foreground">名</span>
      </p>
      <p className="text-sm">
        說了 <b className="font-heading tabular-nums">{me.speakTimes.toLocaleString()}</b> 句，
        佔這群 {share}%
      </p>
      <ul className="grid gap-1.5 border-t-2 border-dashed border-caramel-soft pt-3 text-sm">
        {kinds.map(k => (
          <li
            key={k.label}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem] items-center gap-2"
          >
            <span className="text-muted-foreground">{k.label}</span>
            <span aria-hidden="true" className="h-1.5 rounded-full bg-card">
              <span
                className="block h-full rounded-full bg-caramel"
                style={{ width: `${(k.n / top) * 100}%` }}
              />
            </span>
            <span className="text-right tabular-nums">{(k.n ?? 0).toLocaleString()}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {[
          me.lastSpeakTS && `上次說話 ${ago(me.lastSpeakTS, now)}`,
          me.unsendCnt && `收回過 ${me.unsendCnt} 次`,
        ]
          .filter(Boolean)
          .join("，")}
      </p>
    </section>
  );
}
