import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useLiff from "@/context/useLiff";
import useApiData from "@/hooks/useApiData";
import type { GuildSummary, TopicWord } from "@/types/api";
import WordJar from "@/pages/Group/WordJar";
import ArtSlot from "@/components/ArtSlot";
import { PERIODS, get, type Period } from "@/pages/Group/shared";

// 我的話題：我最近最常說的字，可以只看某一群。群組整體的話題在群組頁的「話題」分頁。
export default function Topics() {
  const { loggedIn } = useLiff();
  const [days, setDays] = useState<Period>("30");
  const [groupId, setGroupId] = useState("all");
  const groups = useApiData(() => get<GuildSummary[]>("/api/guilds"), loggedIn, [loggedIn]);
  const words = useApiData(
    () => get<TopicWord[]>("/api/topic/me", { days, ...(groupId !== "all" ? { groupId } : {}) }),
    loggedIn,
    [loggedIn, days, groupId]
  );
  const list = Array.isArray(groups.data) ? groups.data : [];
  const group = list.find(g => g.groupId === groupId);

  useEffect(() => {
    document.title = "我的話題";
  }, []);

  if (!loggedIn) return <AccessDenied title="登入後就能看到你的話題" />;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <ArtSlot name="pageTopics" label={false} className="w-16 shrink-0 rounded-2xl md:w-20" />
          <h1 className="font-heading text-2xl font-black md:text-3xl">我的話題</h1>
        </div>
        <FilterChips
          label="期間"
          wrap
          value={days}
          onChange={setDays}
          chips={PERIODS.map(p => ({ ...p }))}
        />
      </div>

      {list.length > 0 && (
        <FilterChips
          label="哪個群組"
          value={groupId}
          onChange={setGroupId}
          chips={[
            { key: "all", label: "全部群組" },
            ...list.map(g => ({ key: g.groupId, label: g.groupName })),
          ]}
        />
      )}

      {words.loading && <Skeleton className="h-72 rounded-[1.25rem]" />}
      {words.error && <LoadError message="話題載入失敗。" onRetry={words.reload} />}
      {words.data?.length === 0 && (
        <div className="grid justify-items-center gap-2 rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          <ArtSlot name="miyakoEmpty" label={false} className="h-32 w-auto bg-transparent" />
          <p>這段時間你還沒聊出話題</p>
        </div>
      )}
      {!!words.data?.length && <WordJar words={words.data} label="我的話題" />}

      {group && (
        <Link
          to={`/group/${group.groupId}/topics`}
          className="flex min-h-12 items-center justify-between rounded-[1.25rem] border-2 border-caramel-soft px-4 font-heading font-bold outline-none hover:border-caramel focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          看「{group.groupName}」大家在聊什麼
          <ChevronRightIcon aria-hidden="true" className="size-5 text-muted-foreground" />
        </Link>
      )}
    </div>
  );
}
