import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { GemIcon } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PageHeader from "@/components/PageHeader";
import useTrackTab from "@/hooks/useTrackTab";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import Achievements from "@/pages/Achievements";
import Characters from "./Characters";

// 餘額另外抓：失敗不擋圖鑑，也不能顯示成 0
const fetchStones = () =>
  api.get<{ total: number | string }>("/api/inventory/total-god-stone").then(r => {
    const n = Number(r.data.total);
    return Number.isFinite(n) ? n : null;
  });

// 收藏：角色圖鑑（含女神石商店）＋成就。
export default function Collection() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "achievements" ? "achievements" : "characters";
  useTrackTab(tab);
  const stoneData = useApiData(fetchStones, true, []);
  const [remain, setRemain] = useState<number | null>(null);
  const stones = remain ?? stoneData.data;

  useEffect(() => {
    document.title = "收藏";
  }, []);

  return (
    <>
      <PageHeader
        title="收藏"
        art="pageBag"
        actions={
          stones !== null ? (
            <p className="flex h-8 items-center gap-1 rounded-full bg-caramel px-3 font-heading text-sm font-bold text-custard tabular-nums dark:bg-currency-bg">
              <GemIcon className="size-4" aria-hidden="true" />
              <span className="sr-only">女神石</span>
              {stones.toLocaleString()}
            </p>
          ) : undefined
        }
      />
      <Tabs
        value={tab}
        onValueChange={v => setParams(v === "achievements" ? { tab: v } : {}, { replace: true })}
        className="mb-4"
      >
        <TabsList className="w-full sm:w-80">
          <TabsTrigger value="characters" className="min-h-9 flex-1 sm:px-6">
            角色
          </TabsTrigger>
          <TabsTrigger value="achievements" className="min-h-9 flex-1 sm:px-6">
            成就
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "characters" ? (
        <Characters stones={stones} onSpent={setRemain} />
      ) : (
        <Achievements embedded />
      )}
    </>
  );
}
