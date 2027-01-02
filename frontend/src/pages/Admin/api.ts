import { useCallback, useState } from "react";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";

// 後台的請求都自己處理 403（權限不夠時留在原頁說明），不要被全域攔截器踢回首頁。
const opts = { skipForbiddenRedirect: true };

export const adminGet = <T>(url: string) => api.get<T>(url, opts).then(r => r.data);

export function adminSend<T = unknown>(
  method: "post" | "put" | "delete",
  url: string,
  data?: unknown,
  timeout?: number
) {
  return api.request<T>({ method, url, data, timeout, ...opts }).then(r => r.data);
}

/** 錯誤轉成給管理員看的一句話：先對錯誤碼，再用後端訊息，最後 fallback */
export function failText(err: unknown, fallback: string, byCode: Record<string, string> = {}) {
  const { status, message } = apiError(err);
  if (status === 403) return "權限不足，這個動作需要更高的管理權限。";
  if (message && byCode[message]) return byCode[message];
  return typeof message === "string" && message.trim() ? message : fallback;
}

/**
 * 後台列表：第一次載入走 useApiData（三態分開），存檔後用 refresh() 靜靜換新資料，
 * 不讓列表閃回骨架。
 */
export function useAdminList<T>(url: string, enabled = true) {
  const base = useApiData(() => adminGet<T[]>(url), enabled, [url]);
  const [fresh, setFresh] = useState<{ url: string; data: T[] } | null>(null);
  const list = fresh?.url === url ? fresh.data : base.data;
  const refresh = useCallback(
    () => adminGet<T[]>(url).then(data => setFresh({ url, data })),
    [url]
  );
  return {
    list,
    loading: base.loading && !list,
    error: base.error && !list,
    reload: base.reload,
    refresh,
  };
}

/** 編輯單的送出狀態：成功回 true，失敗把錯誤留在表單裡 */
export function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (
    fn: () => Promise<unknown>,
    fallback: string,
    byCode?: Record<string, string>
  ) => {
    setSaving(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(failText(err, fallback, byCode));
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, setError, run };
}

/** 刪除給 EditorSheet 用：失敗時丟出可以直接顯示的訊息 */
export async function sendOrThrow(
  fn: () => Promise<unknown>,
  fallback: string,
  byCode?: Record<string, string>
) {
  try {
    await fn();
  } catch (err) {
    throw new Error(failText(err, fallback, byCode), { cause: err });
  }
}
