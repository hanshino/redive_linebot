// Umami 自訂事件。統計只為了看「大家用哪些功能、在哪裡卡住」，不送任何個人資料
// （不帶 userId、群組 ID、暱稱；網址裡的 ID 一律換成 :id）。
// 統計腳本被擋掉或還沒載入時，事件直接丟掉，不影響功能。

type Data = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Data) => void; identify?: (data: Data) => void };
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
