import { Fragment, useMemo, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowLeftIcon, ArrowLeftRightIcon, CircleHelpIcon } from "lucide-react";
import InfoSheet from "@/components/InfoSheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RaidRosterEntry } from "@/types/api";
import {
  BONUS,
  fighterOf,
  headOf,
  MOVE,
  preview,
  TRAIT,
  TRAIT_HELP,
  WEAKNESS,
  works,
  type Roster,
  type Slots,
} from "./meta";
import { ANSWERS, isWeak, strengthOf, type Puzzle } from "./raidRules";

type Filter = "all" | "answer" | "weak" | "mate" | "trial";

export function Head({ unitId, className }: { unitId: number; className?: string }) {
  return <img src={headOf(unitId)} alt="" decoding="async" className={cn("bg-muted", className)} />;
}

// 選角：一次只排一刀。奶油紙面、全螢幕；電腦上是置中的一張紙。
export default function Picker({
  open,
  strikeNo,
  puzzle,
  roster,
  used,
  plans,
  sending,
  onChange,
  onRecommend,
  onStrike,
  onClose,
}: {
  open: boolean;
  /** 正在排第幾刀 */
  strikeNo: number;
  puzzle: Puzzle;
  roster: Roster;
  /** 今天出戰過的角色 */
  used: ReadonlySet<number>;
  /** 三刀的排法，出過的那幾刀不會動 */
  plans: Slots[];
  sending: boolean;
  onChange: (plans: Slots[]) => void;
  onRecommend: () => void;
  onStrike: () => void;
  onClose: () => void;
}) {
  const current = strikeNo - 1;
  const team = plans[current];
  const [picked, setPicked] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [help, setHelp] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  const answer = ANSWERS[puzzle.move];
  const need = TRAIT[answer];
  const result = preview(team, roster, puzzle);
  const missing = team.filter(id => id === null).length;

  // 依今日強度排，選取時順序不跳動；出戰過的排最後
  const ordered = useMemo(
    () =>
      [...roster.values()].sort(
        (a, b) =>
          Number(used.has(a.unitId)) - Number(used.has(b.unitId)) ||
          strengthOf(fighterOf(b), puzzle) - strengthOf(fighterOf(a), puzzle)
      ),
    [roster, used, puzzle]
  );
  const guilds = new Set(
    team.flatMap((id, n) => (id !== null && n !== picked ? (roster.get(id)?.guild ?? []) : []))
  );
  const shown = ordered.filter(entry => {
    if (filter === "answer") return entry.trait === answer;
    if (filter === "weak") return isWeak(entry, puzzle.weakness);
    if (filter === "mate") return entry.guild !== null && guilds.has(entry.guild);
    return filter === "all" || entry.isTrial;
  });

  const filterBy = (next: Filter) => {
    setFilter(next);
    grid.current?.scrollTo({ top: 0 });
  };
  const setTeam = (next: Slots) => onChange(plans.map((plan, n) => (n === current ? next : plan)));

  const put = (unitId: number) => {
    const at = team.indexOf(unitId);
    if (at >= 0) {
      setTeam(team.map(id => (id === unitId ? null : id)));
      setPicked(at);
      return;
    }
    const next = team.map((id, n) => (n === picked ? unitId : id));
    onChange(
      plans.map((plan, n) => {
        if (n === current) return next;
        return n > current ? plan.map(id => (id === unitId ? null : id)) : plan;
      })
    );
    const free = [1, 2].map(d => (picked + d) % 3).find(n => next[n] === null);
    if (free !== undefined) setPicked(free);
  };
  const swap = (n: number) => {
    const next = [...team];
    [next[n - 1], next[n]] = [next[n], next[n - 1]];
    setTeam(next);
  };
  const isLit = (entry: RaidRosterEntry) => {
    const at = team.indexOf(entry.unitId);
    if (at >= 0) return works(entry, at, result, puzzle);
    const tried = team.map((id, n) => (n === picked ? entry.unitId : id));
    return works(entry, picked, preview(tried, roster, puzzle), puzzle);
  };

  return (
    <Dialog.Root open={open} onOpenChange={next => !next && !sending && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 max-md:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={e => e.preventDefault()}
          className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none data-open:animate-in data-open:slide-in-from-bottom-10 data-open:fade-in-0 md:inset-x-0 md:inset-y-6 md:mx-auto md:max-w-2xl md:overflow-hidden md:rounded-[20px] md:border-2 md:border-caramel"
        >
          <header className="flex items-center gap-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] pr-2 pb-1.5 pl-1.5">
            <Button
              variant="ghost"
              size="icon"
              aria-label="返回"
              disabled={sending}
              onClick={onClose}
            >
              <ArrowLeftIcon className="size-5" />
            </Button>
            <Dialog.Title className="mr-auto font-heading text-xl font-black">
              第 {strikeNo} 刀
            </Dialog.Title>
            <span className="rounded-full border-2 border-caramel bg-card px-3 py-0.5 text-sm font-bold">
              弱點 {WEAKNESS[puzzle.weakness]}
            </span>
            <Button variant="ghost" size="icon" aria-label="特質說明" onClick={() => setHelp(true)}>
              <CircleHelpIcon className="size-5" />
            </Button>
          </header>

          <div className="mx-auto grid w-full max-w-md grid-cols-[1fr_30px_1fr_30px_1fr] items-center px-3.5 pt-3 pb-1.5">
            {team.map((id, n) => {
              const entry = id === null ? undefined : roster.get(id);
              const hit = n === puzzle.slot;
              return (
                <Fragment key={n}>
                  {n > 0 && (
                    <button
                      type="button"
                      aria-label={`交換 ${n} 號位與 ${n + 1} 號位`}
                      disabled={team[n] === null && team[n - 1] === null}
                      onClick={() => swap(n)}
                      className="grid h-12 place-items-center disabled:opacity-25"
                    >
                      <ArrowLeftRightIcon className="size-4.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-pressed={n === picked}
                    aria-label={`${n + 1} 號位${entry ? `，${entry.name}` : ""}`}
                    onClick={() => setPicked(n)}
                    className={cn(
                      "relative flex h-34 min-w-0 flex-col items-center rounded-[18px] border-2 bg-card pt-2 [@media(max-height:700px)]:h-30",
                      entry ? "border-caramel" : "border-dashed border-border",
                      n === picked && "bg-slot ring-2 ring-caramel"
                    )}
                  >
                    {hit && (
                      <span
                        className={cn(
                          "absolute -top-3.5 rounded-full border-2 border-background px-2.5 text-[13px] font-bold whitespace-nowrap",
                          result.blocked ? "bg-miyako text-on-miyako" : "bg-cherry text-card"
                        )}
                      >
                        {result.blocked ? `擋下${MOVE[puzzle.move]}` : `${MOVE[puzzle.move]} 減半`}
                      </span>
                    )}
                    {entry ? (
                      <>
                        <Head
                          unitId={entry.unitId}
                          className="mt-0.5 size-14.5 rounded-[13px] [@media(max-height:700px)]:size-11"
                        />
                        <span className="max-w-full truncate px-1 font-heading text-[15px] font-bold">
                          {entry.name}
                        </span>
                        <span className="text-xs font-bold whitespace-nowrap">
                          {result.hits[n].bonuses.map(b => BONUS[b]).join(" ")}
                        </span>
                      </>
                    ) : (
                      <span className="m-auto font-heading text-4xl font-black text-border">
                        {n + 1}
                      </span>
                    )}
                  </button>
                </Fragment>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => filterBy(result.blocked ? "all" : "answer")}
            className="mx-3.5 min-h-11 text-sm font-medium"
          >
            {result.blocked ? (
              `${need}會擋下打 ${puzzle.slot + 1} 號位的${MOVE[puzzle.move]}`
            ) : (
              <>
                {puzzle.slot ? `1 到 ${puzzle.slot + 1} 號位` : "1 號位"}放{need}可以擋
                {MOVE[puzzle.move]}
                <span className="ml-3 font-bold underline underline-offset-3">找{need}</span>
              </>
            )}
          </button>

          <div className="flex shrink-0 [scrollbar-width:none] gap-1.5 overflow-x-auto border-b-2 border-dashed border-caramel-soft px-3.5 pt-1 pb-2.5">
            {(
              [
                ["all", "全部"],
                ["answer", need],
                ["weak", "吃弱點"],
                ["mate", "同公會"],
                ["trial", "試用"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => filterBy(key)}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border-2 px-3 font-heading text-sm font-bold",
                  filter === key
                    ? "border-caramel bg-caramel text-miyako dark:border-miyako dark:bg-miyako dark:text-on-miyako"
                    : "border-caramel-soft bg-card text-muted-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            ref={grid}
            className="grid flex-1 auto-rows-min grid-cols-5 content-start gap-x-1 gap-y-2 overflow-y-auto overscroll-contain px-2.5 py-3 md:grid-cols-8"
          >
            {shown.map(entry => {
              const { unitId } = entry;
              const gone = used.has(unitId);
              const here = team.includes(unitId);
              const later = plans.findIndex((plan, n) => n > current && plan.includes(unitId));
              const lit = !gone && later < 0 && isLit(entry);
              return (
                <button
                  key={unitId}
                  type="button"
                  disabled={gone}
                  aria-pressed={here}
                  onClick={() => put(unitId)}
                  className={cn(
                    "relative min-w-0 rounded-[14px] border-2 border-transparent pt-1 pb-0.5 text-center text-[13px] leading-snug",
                    here && "border-caramel bg-slot",
                    gone && "text-muted-foreground"
                  )}
                >
                  <Head
                    unitId={unitId}
                    className={cn("mx-auto size-14 rounded-[13px]", gone && "opacity-35 grayscale")}
                  />
                  {!gone && isWeak(entry, puzzle.weakness) && (
                    <span className="absolute top-0.5 left-0.5 rounded-[7px] border-[1.5px] border-background bg-caramel px-1 text-xs font-bold text-background">
                      弱點
                    </span>
                  )}
                  <span className="absolute top-11 right-0.5 rounded-[7px] border-[1.5px] border-background bg-card px-1 text-xs font-bold text-currency">
                    {entry.isTrial ? "試用" : `${entry.star}★`}
                  </span>
                  <span className="block truncate">{entry.name}</span>
                  <span
                    className={cn(
                      "mx-auto block w-13 rounded-full text-xs",
                      lit ? "bg-miyako font-bold text-on-miyako" : "text-muted-foreground"
                    )}
                  >
                    {gone ? "已出戰" : later >= 0 ? `第 ${later + 1} 刀` : TRAIT[entry.trait]}
                  </span>
                </button>
              );
            })}
            {shown.length === 0 && (
              <p className="col-span-full p-5 text-center text-muted-foreground">
                {filter === "mate" ? "先放一隻角色，就會列出同公會的隊友。" : "沒有符合的角色。"}
              </p>
            )}
          </div>

          <footer className="grid grid-cols-[1fr_1.35fr] gap-2.5 border-t-2 border-caramel-soft bg-card px-3.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <Button
              variant="outline"
              size="lg"
              disabled={sending}
              onClick={() => {
                onRecommend();
                setPicked(0);
              }}
            >
              一鍵推薦
            </Button>
            <Button size="lg" disabled={missing > 0 || sending} onClick={onStrike}>
              {missing > 0 ? `還差 ${missing} 隻` : sending ? "出刀中…" : "出刀"}
            </Button>
          </footer>
          <InfoSheet open={help} onOpenChange={setHelp} title="特質" description="八種特質的效果">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-2.5">
              {TRAIT_HELP.map(([trait, text]) => (
                <Fragment key={trait}>
                  <dt className="font-bold">{TRAIT[trait]}</dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </Fragment>
              ))}
            </dl>
          </InfoSheet>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
