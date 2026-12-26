import { useEffect, useRef } from "react";
import { page, track } from "@/lib/analytics";

/** 分頁換了就記一次。不寫在 onValueChange：點一下它會觸發兩次（按下、取得焦點） */
export default function useTrackTab(tab: string) {
  const last = useRef(tab);
  useEffect(() => {
    if (last.current === tab) return;
    last.current = tab;
    track("tab", { page: page(), tab });
  }, [tab]);
}
