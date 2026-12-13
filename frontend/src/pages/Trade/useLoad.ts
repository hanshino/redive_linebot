import { useCallback, useEffect, useState } from "react";

/** 最後一個非 null 的值：抽屜關閉時網址參數已清掉，滑出動畫期間仍畫原本的內容。 */
export function useLast<T extends string | number>(v: T | null): T | null {
  const [last, setLast] = useState(v);
  if (v !== null && v !== last) setLast(v);
  return v ?? last;
}

/**
 * 交易所用的取資料 hook：跟 useApiData 一樣分 loading / error / data，
 * 差在 rev 變了（買賣成交後）會重抓，但重抓期間保留舊資料，畫面不閃。
 * key 換了（例如換一隻角色）才算新資料，舊的立刻不算數。key 為 null 時不抓。
 */
export default function useLoad<T>(fetcher: () => Promise<T>, key: string | null, rev = 0) {
  const [st, setSt] = useState<{ key: string | null; data: T | null; failed: boolean }>({
    key: null,
    data: null,
    failed: false,
  });
  const [n, setN] = useState(0);

  useEffect(() => {
    if (key === null) return undefined;
    let alive = true;
    fetcher()
      .then(data => alive && setSt({ key, data, failed: false }))
      .catch(
        () => alive && setSt(s => ({ key, data: s.key === key ? s.data : null, failed: true }))
      );
    return () => {
      alive = false;
    };
    // fetcher 每次 render 都是新函式；觸發條件是 key、rev 與重試次數。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, rev, n]);

  // 重試：回到 loading 再抓一次
  const reload = useCallback(() => {
    setSt(s => (s.failed ? { ...s, key: null } : s));
    setN(x => x + 1);
  }, []);

  const settled = key !== null && st.key === key;
  return {
    data: settled ? st.data : null,
    loading: key !== null && !settled,
    error: settled && st.failed && st.data === null,
    reload,
  };
}
