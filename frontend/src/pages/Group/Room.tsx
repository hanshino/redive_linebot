import { useEffect } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router";
import { ChevronLeftIcon, LockIcon } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import { cn } from "@/lib/utils";
import { Face } from "@/pages/Rankings/Podium";
import type { GroupAccess, GuildDetail } from "@/types/api";
import Battle from "./Battle";
import Orders from "./Orders";
import Settings from "./Settings";
import Talk from "./Talk";
import GroupTopics from "./Topics";
import { GROUP_ID, SECTIONS, get, type SectionKey } from "./shared";

// 一個群組一頁，依身分顯示：成員看發言、話題、指令；管理員多了設定與戰隊。
// 舊網址 /group/:id/record|config|battle 與 /source/:id/customer/orders 都是這頁的分頁。

export default function Room() {
  const { groupId = "", section: raw } = useParams();
  const { loggedIn } = useLiff();
  const valid = GROUP_ID.test(groupId);
  const section: SectionKey = SECTIONS.some(s => s.key === raw) ? (raw as SectionKey) : "record";

  const access = useApiData(
    () => get<GroupAccess>(`/api/groups/${groupId}/me`),
    loggedIn && valid,
    [groupId]
  );
  const allowed = Boolean(access.data?.member || access.data?.admin);
  const admin = Boolean(access.data?.admin);
  const info = useApiData(() => get<GuildDetail>(`/api/guilds/${groupId}`), allowed, [groupId]);

  useEffect(() => {
    document.title = info.data?.groupName ?? "群組";
  }, [info.data?.groupName]);

  if (!loggedIn) return <AccessDenied title="登入後就能看到群組" />;
  if (!valid) return <Gate title="找不到這個群組" />;
  if (access.loading) return <Skeleton className="mx-auto h-64 max-w-5xl rounded-[1.25rem]" />;
  if (access.error) return <LoadError className="mx-auto max-w-xl" onRetry={access.reload} />;
  if (!allowed) return <Gate title="你不在這個群組裡" note="在群組裡說句話，布丁就會記得你。" />;

  const tabs = SECTIONS.filter(s => admin || !s.admin);
  const locked = !tabs.some(t => t.key === section);
  const name = info.data?.groupName ?? "群組";

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild className="-ml-2 shrink-0">
          <Link to="/groups" aria-label="我的群組">
            <ChevronLeftIcon />
          </Link>
        </Button>
        {info.loading ? (
          <Skeleton className="size-14 rounded-2xl" />
        ) : (
          <Face
            src={info.data?.pictureUrl ?? null}
            name={name}
            className="size-14 rounded-2xl border-2 border-caramel bg-slot text-xl text-foreground"
          />
        )}
        <div className="min-w-0">
          {info.loading ? (
            <Skeleton className="h-8 w-40" />
          ) : (
            <h1 className="truncate font-heading text-2xl font-black">{name}</h1>
          )}
          {info.data?.count ? (
            <p className="text-sm text-muted-foreground">{info.data.count} 人</p>
          ) : null}
        </div>
      </header>

      <SectionTabs groupId={groupId} tabs={tabs} current={section} />

      {locked ? (
        <Gate
          inline
          title="只有管理員能看這一頁"
          action={{ to: `/group/${groupId}/record`, label: "看發言" }}
        />
      ) : (
        <Section section={section} groupId={groupId} admin={admin} memberCount={info.data?.count} />
      )}
    </div>
  );
}

function Section({
  section,
  groupId,
  admin,
  memberCount,
}: {
  section: SectionKey;
  groupId: string;
  admin: boolean;
  memberCount?: number;
}) {
  if (section === "topics") return <GroupTopics groupId={groupId} />;
  if (section === "orders") return <Orders sourceId={groupId} canEdit={admin} />;
  if (section === "config") return <Settings groupId={groupId} />;
  if (section === "battle") return <Battle groupId={groupId} />;
  return <Talk groupId={groupId} memberCount={memberCount} />;
}

function SectionTabs({
  groupId,
  tabs,
  current,
}: {
  groupId: string;
  tabs: readonly (typeof SECTIONS)[number][];
  current: SectionKey;
}) {
  const { search } = useLocation();
  return (
    <nav aria-label="群組分頁" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max min-w-full gap-1 rounded-full border-2 border-caramel-soft bg-card p-1 md:min-w-0">
        {tabs.map(t => (
          <li key={t.key} className="flex-1 md:flex-none">
            <NavLink
              to={{ pathname: `/group/${groupId}/${t.key}`, search }}
              replace
              aria-current={t.key === current ? "page" : undefined}
              className={cn(
                "flex min-h-10 w-full items-center justify-center rounded-full px-4 font-heading text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                t.key === current
                  ? "bg-caramel text-custard dark:text-on-custard"
                  : "text-muted-foreground hover:text-foreground active:bg-muted"
              )}
            >
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Gate({
  title,
  note,
  inline = false,
  action = { to: "/groups", label: "回到我的群組" },
}: {
  title: string;
  note?: string;
  /** 放在群組頁裡（已經有 h1）時用 h2 */
  inline?: boolean;
  action?: { to: string; label: string };
}) {
  const Heading = inline ? "h2" : "h1";
  return (
    <div className="flex justify-center py-10">
      <div
        role="alert"
        className="grid w-full max-w-sm justify-items-center gap-3 rounded-[1.25rem] border-2 border-caramel bg-card p-8 text-center"
      >
        <LockIcon className="size-10 text-muted-foreground" aria-hidden="true" />
        <Heading className="font-heading text-xl font-bold">{title}</Heading>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
        <Button variant="outline" asChild className="mt-2 w-full">
          <Link to={action.to}>{action.label}</Link>
        </Button>
      </div>
    </div>
  );
}
