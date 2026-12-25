# AGENTS.md

本指引適用於整個 redive_linebot 專案。這是公主連結 Re:Dive 的 LINE 機器人，包含遊戲、群組管理、Gemini 對話及 LINE LIFF 管理介面。詳細架構與部署流程見 [CLAUDE.md](CLAUDE.md)，功能規格見 `docs/`。

## 本機開發

從根目錄執行下列指令。首次設定時，若尚無 `.env`，從 `.env.example` 複製並填入本機設定。後端、worker 與 Knex 共用根目錄的 `.env`。不要輸出或提交密鑰。

| 指令                        | 用途                                    |
| --------------------------- | --------------------------------------- |
| `yarn setup`                | 安裝後端與前端依賴                      |
| `make infra`                | 以 Docker 啟動 MySQL、Redis、phpMyAdmin |
| `yarn dev`                  | 在主機同時啟動後端與前端                |
| `yarn --cwd app dev:worker` | 另行啟動排程，會實際執行背景工作        |
| `make help`                 | 查看可用的 Makefile 目標                |

Vite 在 3000 埠將 `/api`、`/webhooks`、`/socket.io` 代理到後端的 9527 埠。需要公開測試 LINE 時，`make cf-go` 會啟動 Cloudflare tunnel、修改 LINE webhook 與 LIFF endpoint，並覆寫 `.env` 的 `APP_DOMAIN`。若 tunnel 已啟動，可用 `make cf-tunnel` 同步網址。更新後重啟 bot，讓 Flex 圖片使用新網址。

## 後端

- `app/` 以 TypeScript 撰寫（編譯為 CommonJS），慣例與分層規則見 `CLAUDE.md` 與 `app/eslint/architecture.js`。查看 `app/src/app.ts` 的 `App` 了解 middleware 順序。保留群組設定、postback、限流、別名、指令路由與 Gemini fallback 的執行順序。
- `app/server.ts` 啟動 Express 與 Socket.IO。`POST /webhooks/line` 掛載於 `app/src/lib/bot/native/server.ts`。`BOT_ENGINE` 可留空或設為 `native`。
- 新指令通常在領域 controller 匯出 `.router` 陣列，再接到 `OrderBased`。注意 `GlobalOrderBase` 先執行，使用者自訂指令 `CustomerOrderBased` 後執行。
- 後端檔案放在 `app/src/<層>/<領域>/<檔案>.ts`，每一層共用同一份領域清單。清單與檔名規則在 `app/eslint/architecture.js`，由 `yarn lint` 檢查。Flex 訊息由 templates 組裝。
- 遊戲常數、外部連結與色彩定義在 `app/config/default.json`，以 `require("config").get(...)` 讀取。
- 排程由 `app/tasks.ts` 獨立執行。新增工作時在 `app/bin/` 放腳本，並於 `app/config/crontab.config.ts` 登記。worker 不啟動 HTTP server。

## LINE 群組訊息

設計訊息前，逐欄區分公開資訊與個人資訊。群組 Flex 只顯示共享遊戲狀態及歸屬明確的公開事件。個人額度、進度、EXP、獎勵、帳本與歷史紀錄留在 LIFF 或私訊，即使是觸發指令者本人的資料也一樣。

高頻操作優先採用靜默處理、限流、彙整或里程碑公告。延遲群組公告必須沿用 `replyTokenQueue` 與 `broadcastQueue`，禁止改用 LINE Push。

## 資料與 migration

- MySQL schema 以 `app/migrations/` 的 Knex migration 為準。使用 `cd app && yarn knex migrate:make <name>` 產生檔案，再編輯內容。不要手建 migration 檔或新增 Docker 初始化 SQL。
- 確認連線指向全新本機資料庫後，執行 `cd app && yarn migrate && yarn knex seed:run`。建庫沿用 MySQL 8 預設 collation 或明確指定 `utf8mb4_0900_ai_ci`，避免後續 migration 發生 collation 衝突。
- Redis 儲存快取與各訊息來源的狀態。狀態預設值見 `app/bot.config.ts`，每次寫入重設 3600 秒 TTL，實作見 `app/src/lib/bot/native/state-store.ts`。
- SQLite 連線由 `app/src/util/sqlite.ts` 建立。`app/assets/redive_tw.db` 是唯讀遊戲資料，`app/assets/task.db` 保存本機任務紀錄。

## 前端

`frontend/` 使用 ESM、TypeScript、Vite、React Router、Tailwind v4、shadcn/ui 與 motion。入口為 `frontend/src/main.tsx` → `App.tsx`，頁面放在 `frontend/src/pages/`。登入依賴 LINE LIFF，驗證頁面時留意 LIFF 環境。

修改 UI 前先讀 [DESIGN.md](DESIGN.md)。沿用「布丁屋集點卡」設計，避免重複標籤與多餘說明。插圖位置見 `frontend/src/art.ts`，美術指引見 `docs/art-direction.md`。

## 程式風格與驗證

沿用 ESLint 與 Prettier 設定，使用雙引號、ES5 尾逗號、每行 100 字元。依改動範圍從根目錄執行檢查，回報實際執行結果及未驗證項目。

- 後端使用 Jest，測試放在相關模組旁的 `__tests__/`。單檔用 `yarn --cwd app test --runTestsByPath path/to/file.test.ts`，路徑相對於 `app/`。完整後端測試用 `yarn test`。
- 前端尚未配置測試執行器。`yarn build:frontend` 先執行 `tsc --noEmit` 再以 Vite 建置。介面變更另驗證受影響的操作流程。
- 使用 `yarn lint:app`、`yarn lint:frontend` 或 `yarn lint` 檢查程式碼，`yarn format:check` 檢查格式。

## 部署注意事項

CI 在 `.github/workflows/main.yml` 建置 linux/arm64 映像並推送至 GHCR。正式環境位於 ap-east-2 的 EC2，使用主機上 `~/stack` 的 Compose 與 Caddy。部署 webhook 和備援計時器都會更新整個共用 stack。`redive-migrate` 完成後才會啟動 bot 與 worker，正常部署無須手動執行 migration。

`docker-compose.traefik.yml` 是舊設定，仍記錄 Caddy 轉送至 bot 的四個路徑前綴 `/api`、`/webhooks`、`/bot-assets`、`/socket.io`。保留此檔，直到這份清單已移到其他地方。

AWS 操作遵守上層 AGENTS.md 的帳號與資源限制。此專案僅可操作 ap-east-2 中名稱為 `hanshino-*` 或專案 `RESOURCES.md` 列出的資源。禁止改動 `cs-goldenup*` 與 default VPC。任何 AWS 寫入前，先列出 Region、資源 ID 與動作，取得使用者明確核可。
