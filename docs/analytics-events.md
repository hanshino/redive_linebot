# 前端統計事件（Umami）

目的：看大家用哪些功能、在哪裡卡住。所有事件都不帶個人資料：沒有 userId、群組 ID、暱稱，網址裡的 ID 一律換成 `:id`。
程式在 `frontend/src/lib/analytics.ts`；頁面瀏覽量由 Umami 腳本自動記，包含 SPA 換頁。

## 事件

| 事件 | 資料 | 何時記 | 用來看 |
|---|---|---|---|
| `action` | `api`, `method` | 任何 POST/PUT/DELETE 成功（`lib/api.ts`） | 哪個功能真的被用：出刀、下注、掛單、轉生、補簽… |
| `api_error` | `api`, `method`, `status`（數字 / `timeout` / `network`）, `code`（後端錯誤碼，可選） | 任何請求失敗，401 除外 | 哪裡最常失敗、失敗原因（例如 `INSUFFICIENT_STONE`） |
| `confirm_open` | `page` | 確認框打開 | 跟 `action` 比對：打開幾次、真的送出幾次 |
| `confirm_cancel` | `page`, `hadError` | 使用者自己關掉確認框 | 放棄率；`hadError` 表示是失敗後才放棄 |
| `sheet_open` | `name` | 抽屜（說明、詳情）打開 | 說明被看多少次，哪些資訊大家會點開 |
| `nav_open` | `hub` | 桌機 / 平板的下拉選單打開 | 大家找東西會先點哪個分類 |
| `load_error` | `page`, `message` | 頁面區塊顯示「載入失敗」 | 哪一頁最常載不出來 |
| `load_retry` | `page` | 按了「重試」 | 使用者願不願意重試 |
| `slow_boot` | `seconds` | 進站載入畫面停超過 3 秒 | 進站卡多久、多常發生 |
| `liff_init_fail` | `msg` | LIFF 初始化失敗 | LINE 端的問題 |
| `img_broken` | `page` | 圖片載不到 | 素材壞掉的頁面 |
| `client_error` | `page`, `msg` | 沒接住的 JS 錯誤 | 前端 bug |

工作階段標籤（`umami.identify`）：`client`（`line` / `browser`）、`liffSize`（`full` / `tall` / `compact` / `none`）。

## 常用分析

- 功能熱度：`action` 依 `api` 分組；搭配各頁瀏覽量看「看了但沒動手」的頁面。
- 中斷感：`confirm_open` 對 `confirm_cancel`、`api_error` 依 `api` + `code`、`load_error`、`slow_boot`。
- 入口：Umami 內建的進入頁 / 離開頁報表。
