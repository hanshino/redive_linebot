import { isAxiosError } from "axios";

// 後端錯誤格式不統一：{code,message}、{error}、{message} 都有。
export function apiError(err: unknown): { status?: number; code?: string; message?: string } {
  if (!isAxiosError(err)) return {};
  const body = err.response?.data as
    { code?: string; message?: string; error?: string } | undefined;
  return { status: err.response?.status, code: body?.code, message: body?.message ?? body?.error };
}

/** 依錯誤碼挑文案，沒對到就用後端訊息，再不行用 fallback。 */
export function errorText(err: unknown, byCode: Record<string, string>, fallback: string) {
  const { code, message } = apiError(err);
  return (code && byCode[code]) || message || fallback;
}
