// Umami 自訂事件。統計只為了看「大家用哪些功能、在哪裡卡住」，不送任何個人資料
// （不帶 userId、群組 ID、暱稱；網址裡的 ID 一律換成 :id）。
// 統計腳本被擋掉或還沒載入時，事件直接丟掉，不影響功能。

type Data = Record<string, string | number | boolean>;
/** Umami 腳本要送出的內容，只寫這裡用到的欄位；頁面瀏覽沒有 name */
type Payload = { url?: string; referrer?: string; name?: string };

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Data) => void; identify?: (data: Data) => void };
    umamiBeforeSend?: (type: string, payload: Payload) => Payload | null;
  }
}

export function track(name: string, data?: Data) {
  try {
    window.umami?.track(name, data);
  } catch {
    // 統計失敗不能影響畫面
  }
}

/** 整個工作階段的分群標籤（LINE 內 / 外部瀏覽器、LIFF 視窗大小），沒有個人資料 */
export function identify(data: Data) {
  try {
    window.umami?.identify?.(data);
  } catch {
    // 同上
  }
}

/** 把網址裡的 LINE ID、數字 ID 換掉、拿掉查詢參數，讓同一種請求歸成一類 */
export function route(url = "") {
  return url
    .split("?")[0]
    .replace(/\/[UCR][0-9a-f]{32}(?=\/|$)/g, "/:id")
    .replace(/\/\d+(?=\/|$)/g, "/:id");
}

export const page = () => route(window.location.pathname);

const isLiffEntry = (path: string) => /^\/liff(\/|$)/.test(path);

/**
 * Umami 每次送出前都會呼叫（index.html 的 data-before-send）。
 * - 網址裡的 LINE ID、數字 ID 換成 :id，查詢參數與 # 後面一律不留（LIFF 會把 token 放在那裡）。
 * - /liff/<size>/... 只是轉址用的入口，不算一次瀏覽，免得每次進站都算成兩頁。
 */
window.umamiBeforeSend = (type, payload) => {
  const { pathname } = new URL(payload.url ?? "/", window.location.origin);
  let path = pathname;
  if (type === "event" && !payload.name && isLiffEntry(pathname)) {
    // 還在入口：等轉址後的那一次。已經轉走：Umami 記的是舊網址，改成現在這頁。
    if (isLiffEntry(window.location.pathname)) return null;
    path = window.location.pathname;
  }
  return {
    ...payload,
    url: route(path),
    ...(payload.referrer ? { referrer: route(payload.referrer.split("#")[0]) } : {}),
  };
};
