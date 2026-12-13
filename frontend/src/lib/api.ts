import axios from "axios";
import { route, track } from "@/lib/analytics";

// Auth is a same-origin HttpOnly cookie; nothing token-shaped is ever held in
// JS, so there is no Authorization header to set and nothing to clear.
const api = axios.create({
  timeout: 10000,
  withCredentials: true,
});

// 403 keeps its old behaviour (bounce home) unless the request opts out with
// `skipForbiddenRedirect: true` (403 as a business error, e.g. no_support).
// 401 only announces itself: LiffProvider listens and syncs its logged-out state. Redirecting or
// re-authenticating from here would race the provider's one-shot session
// exchange into a login loop.
// 統計：每個寫入動作（POST/PUT/DELETE）成功記一次 action，任何請求失敗記一次 api_error。
// 這樣不用在每頁埋點，也看得到哪個功能最常被用、哪裡最常失敗。401 是訪客的正常狀態，不算。
const method = (m?: string) => (m ?? "get").toUpperCase();

api.interceptors.response.use(
  res => {
    if (method(res.config.method) !== "GET")
      track("action", { api: route(res.config.url), method: method(res.config.method) });
    return res;
  },
  err => {
    const status = err.response?.status;
    if (status !== 401) {
      const code = err.response?.data?.error ?? err.response?.data?.code;
      track("api_error", {
        api: route(err.config?.url),
        method: method(err.config?.method),
        status: status ?? (err.code === "ECONNABORTED" ? "timeout" : "network"),
        ...(typeof code === "string" && code.length <= 40 ? { code } : {}),
      });
    }
    if (status === 401) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    } else if (status === 403 && !err.config?.skipForbiddenRedirect) {
      window.dispatchEvent(new CustomEvent("auth:forbidden"));
      window.location.href = "/";
    }
    return Promise.reject(err);
  }
);

declare module "axios" {
  interface AxiosRequestConfig {
    skipForbiddenRedirect?: boolean;
  }
}

export default api;
