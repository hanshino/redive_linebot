import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import { Face } from "@/pages/Rankings/Podium";
import type { GuildSummary } from "@/types/api";
import ArtSlot from "@/components/ArtSlot";
import { ago, get } from "./shared";

// 我的群組：挑一個群組進去。最近說過話的排前面。
export default function Groups() {
  const { loggedIn } = useLiff();
  const list = useApiData(() => get<GuildSummary[]>("/api/guilds"), loggedIn, [loggedIn]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    document.title = "我的群組";
  }, []);

  if (!loggedIn) return <AccessDenied title="登入後就能看到你的群組" />;
  const groups = Array.isArray(list.data) ? list.data : null;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-3">
        <ArtSlot name="pageGroups" label={false} className="w-16 shrink-0 rounded-2xl md:w-20" />
        <h1 className="font-heading text-2xl font-black md:text-3xl">我的群組</h1>
      </div>
      {list.loading && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} className="h-20 rounded-[1.25rem]" />
          ))}
        </div>
      )}
      {list.error && <LoadError onRetry={list.reload} />}
      {groups?.length === 0 && (
        <div className="grid justify-items-center gap-1 rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-8 text-center">
          <ArtSlot name="miyakoEmpty" label={false} className="h-32 w-auto bg-transparent" />
          <p className="font-heading font-bold">布丁還不在你的群組裡</p>
          <p className="text-sm text-muted-foreground">
            把布丁邀進群組，在群組裡說句話，這裡就會出現。
          </p>
        </div>
      )}
      {!!groups?.length && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
          {groups.map(g => (
            <li key={g.groupId}>
              <Link
                to={`/group/${g.groupId}/record`}
                className="flex min-h-20 items-center gap-3 rounded-[1.25rem] border-2 border-caramel-soft bg-card p-3 transition-colors outline-none hover:border-caramel focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted motion-reduce:transition-none"
              >
                <Face
                  src={g.pictureUrl ?? null}
                  name={g.groupName}
                  lazy
                  className="size-14 rounded-2xl bg-slot text-xl text-foreground"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-heading text-lg font-bold">
                    {g.groupName}
                  </span>
                  {g.speakTimes ? (
                    <span className="block text-sm text-muted-foreground">
                      你說過 {g.speakTimes.toLocaleString()} 句
                      {g.lastSpeakTS ? `，${ago(g.lastSpeakTS, now)}說過話` : ""}
                    </span>
                  ) : null}
                </span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
