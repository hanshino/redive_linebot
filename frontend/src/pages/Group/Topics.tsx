import { useState } from "react";
import FilterChips from "@/components/FilterChips";
import LoadError from "@/components/LoadError";
import { Skeleton } from "@/components/ui/skeleton";
import useApiData from "@/hooks/useApiData";
import type { TopicWord } from "@/types/api";
import WordJar from "./WordJar";
import { PERIODS, get, type Period } from "./shared";

// 話題：這群最近在聊什麼（只算字，不掛人名）
export default function GroupTopics({ groupId }: { groupId: string }) {
  const [days, setDays] = useState<Period>("7");
  const words = useApiData(() => get<TopicWord[]>(`/api/topic/group/${groupId}`, { days }), true, [
    groupId,
    days,
  ]);

  return (
    <section
      aria-labelledby="topics-h"
      className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="topics-h" className="font-heading text-lg font-black">
          大家在聊什麼
        </h2>
        <FilterChips
          label="期間"
          wrap
          value={days}
          onChange={setDays}
          chips={PERIODS.map(p => ({ ...p }))}
        />
      </div>
      {words.loading && <Skeleton className="h-72 rounded-[1.25rem]" />}
      {words.error && <LoadError message="話題載入失敗。" onRetry={words.reload} />}
      {words.data?.length === 0 && (
        <p className="rounded-[1.25rem] border-2 border-dashed border-caramel-soft p-8 text-center text-muted-foreground">
          這段時間還沒有聊出話題
        </p>
      )}
      {!!words.data?.length && <WordJar words={words.data} label="群組話題" />}
    </section>
  );
}
