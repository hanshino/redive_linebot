import { MegaphoneIcon } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import type { Announcement } from "@/types/api";

const fetchNews = () => api.get<Announcement[]>("/api/announcements/1").then(r => r.data || []);

// 店內公告：焦糖框，頭條墊淡卡士達底，其餘收成可展開的行。
export default function AnnouncementBoard() {
  const news = useApiData(fetchNews, true, []);
  const [head, ...rest] = news.data ?? [];

  return (
    <section
      aria-labelledby="news-heading"
      className="rounded-[20px] border-2 border-caramel bg-card p-4"
    >
      <h2 id="news-heading" className="mb-3 flex items-center gap-2 text-xl font-bold">
        <MegaphoneIcon className="size-5 text-cherry" aria-hidden="true" /> 店內公告
      </h2>
      {news.loading ? (
        <div className="grid gap-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-10" />
        </div>
      ) : news.error ? (
        // 載入失敗不能說「目前沒有公告」
        <LoadError message="公告載入失敗，請稍後再試。" onRetry={news.reload} />
      ) : !head ? (
        <p className="text-sm text-muted-foreground">目前沒有公告</p>
      ) : (
        <>
          <div className="rounded-xl bg-slot px-3 py-2.5">
            <p className="font-heading font-bold">{head.title}</p>
            {head.content && <p className="text-sm">{head.content}</p>}
          </div>
          {rest.length > 0 && (
            <Accordion type="single" collapsible className="mt-1">
              {rest.slice(0, 3).map((n, i) => (
                <AccordionItem
                  key={i}
                  value={String(i)}
                  className="border-b-0 border-t border-dashed border-caramel-soft"
                >
                  <AccordionTrigger className="min-h-12 text-sm">{n.title}</AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground">
                    {n.content}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </>
      )}
    </section>
  );
}
