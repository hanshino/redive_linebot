# 統計事件（Umami）

目的：看大家用哪些功能、在哪裡卡住。前端與 Bot 都送到同一個 Umami 網站，Bot 的事件網址以 `/bot/` 開頭。

## 隱私

- 不送 LINE 的 userId、群組 ID、暱稱、訊息內容。
- 前端：`index.html` 設定不記查詢參數與 `#`（LIFF 把 token 放在那裡），`umamiBeforeSend` 再把網址裡的 ID 換成 `:id`。
- Bot：玩家與群組只送代號（以 `LINE_CHANNEL_SECRET` 做的 HMAC）。同一個人的代號固定，所以算得出人數，但推不回 LINE ID。換 channel secret 後代號會全部改變。
- 新增事件時，資料欄位只放固定的分類或數字。

# 前端

程式在 `frontend/src/lib/analytics.ts`；頁面瀏覽量由 Umami 腳本自動記，包含 SPA 換頁。`/liff/<size>/...` 是轉址入口，不算瀏覽。載入速度（LCP、INP、CLS…）也由腳本自動記。只有正式網域會送，本機與 tunnel 不會。

## 事件

| 事件             | 資料                                                                                             | 何時記                                    | 用來看                                              |
| ---------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------- | --------------------------------------------------- |
| `action`         | `api`, `method`                                                                                  | 任何 POST/PUT/DELETE 成功（`lib/api.ts`） | 哪個功能真的被用：出刀、下注、掛單、轉生、補簽…     |
| `api_error`      | `api`, `method`, `status`（數字 / `timeout` / `network`）, `code`（後端錯誤碼，可選）            | 任何請求失敗，401 除外                    | 哪裡最常失敗、失敗原因（例如 `INSUFFICIENT_STONE`） |
| `confirm_open`   | `page`                                                                                           | 確認框打開                                | 跟 `action` 比對：打開幾次、真的送出幾次            |
| `confirm_cancel` | `page`, `hadError`                                                                               | 使用者自己關掉確認框                      | 放棄率；`hadError` 表示是失敗後才放棄               |
| `sheet_open`     | `name`                                                                                           | 抽屜（說明、詳情）打開                    | 說明被看多少次，哪些資訊大家會點開                  |
| `nav_open`       | `hub`                                                                                            | 桌機 / 平板的下拉選單打開                 | 大家找東西會先點哪個分類                            |
| `tab`            | `page`, `tab`                                                                                    | 切換排行榜、收藏頁的分頁                  | 哪個分頁有人看                                      |
| `manual_use`     | `command`, `how`（`send` / `copy`）                                                              | 在使用手冊點指令                          | 大家從手冊找哪些指令                                |
| `recap_share`    | 無                                                                                               | 年度回顧成功分享出去                      | 分享率                                              |
| `raid_strike`    | `no`（第幾刀）, `how`（`recommend` 照推薦 / `manual` 自己排或改過）, `blocked`（有沒有擋下招式） | 世界王出刀成功                            | 大家是照推薦還是自己解題，招式難不難擋              |
| `login_start`    | `page`                                                                                           | 按下登入                                  | 訪客在哪一頁決定登入                                |
| `load_error`     | `page`, `message`                                                                                | 頁面區塊顯示「載入失敗」                  | 哪一頁最常載不出來                                  |
| `load_retry`     | `page`                                                                                           | 按了「重試」                              | 使用者願不願意重試                                  |
| `slow_boot`      | `seconds`                                                                                        | 進站載入畫面停超過 3 秒                   | 進站卡多久、多常發生                                |
| `liff_init_fail` | `msg`                                                                                            | LIFF 初始化失敗                           | LINE 端的問題                                       |
| `img_broken`     | `page`                                                                                           | 圖片載不到                                | 素材壞掉的頁面                                      |
| `client_error`   | `page`, `msg`                                                                                    | 沒接住的 JS 錯誤                          | 前端 bug                                            |

工作階段標籤（`umami.identify`）：`client`（`line` / `browser`）、`liffSize`（`full` / `tall` / `compact` / `none`）、`openedFrom`（`utou` 一對一 / `group` / `room` / `external` / `none`）。

# Bot

埋點在路由上：玩家的指令一律用 `command(名稱, 樣式, 動作)` 定義，按鈕與加好友等事件用 `tracked(名稱, 動作)` 包起來（`app/src/controller/common/tracked.ts`）。新增指令時一定要給名稱，所以不會漏記。只有真的執行的指令才算；管理員與除錯指令不記。

每個事件都帶 `sourceType`（`user` / `group` / `room`）、`group`（群組代號，群組才有）。經過 `command` / `tracked` 的另有 `ok`（沒有丟出錯誤）與 `ms`（執行時間）。`ok` 為 true 不代表玩家達成目的，例如石頭不足也是正常回覆。

| 類別         | 事件                                                                                                                                                                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 轉蛋、角色   | `gacha_play` `gacha_pickup` `gacha_ensure` `gacha_europe` `gacha_bag` `godstone_shop` `character_rankup` `character_full_rankup`（說明：加 `_manual`） `status_character` `status_godstone`                                                                                         |
| 猜拳         | `janken_duel` `janken_play` `janken_challenge` `janken_rank`；按鈕 `janken_decide`（出拳） `janken_challenge_accept`                                                                                                                                                                |
| 世界王、職業 | `worldboss_status` `job_change` `job_status`；按鈕 `worldboss_attack` `job_<swordman/mage/thief>_<start/play>`                                                                                                                                                                      |
| 賽跑         | `race_status` `race_bet` `race_bet_manual` `race_history`                                                                                                                                                                                                                           |
| 交易         | `public_market` `market_transfer` `market_fast_transfer`；按鈕 `market_transfer_confirm`                                                                                                                                                                                            |
| 等級、狀態   | `level_status` `level_friend_status` `prestige_status` `prestige_entry` `xp_history` `weather_today` `achievement` `title` `year_recap`                                                                                                                                             |
| 群組         | `group_config` `group_panel` `group_topics` `my_word_cloud` `set_sender` `battle_done` `battle_reset` `battle_list`                                                                                                                                                                 |
| 自訂指令     | `order_create` `order_create_keyword` `order_delete` `order_list` `customer_order_hit` `global_order_hit`                                                                                                                                                                           |
| 訂閱、兌換   | `subscribe_coupon` `subscribe_coupon_manual` `subscribe_buy` `coupon_use` `auto_settings`                                                                                                                                                                                           |
| 其他         | `help` `link` `image_upload` `ai_reset` `bot_greet` `whos_problem`；`ai_conversation`（`result`：`reply` AI 有回 / `empty` 只標記沒打字 / `quota` 總額度用完 / `error` 出錯 / `limited` 這個人的次數用完，提醒一次 / `silent` 提醒過了，不再回；私訊閒聊的 `sourceType` 是 `user`） |
| Bot 進出     | `bot_follow` `bot_unfollow` `bot_join` `bot_leave`                                                                                                                                                                                                                                  |

2026-12 之前的資料不能直接比較：當時所有玩家共用同一個工作階段、按鈕完全沒記，而且指令是看文字比對，群組關掉功能也會算一次。

## 常用分析

- Bot 功能的使用人數：依事件看不重複工作階段；使用群組數：看 `group` 的不重複值。工作階段每月會換一次，跨月人數看 distinct ID。

- 功能熱度：`action` 依 `api` 分組；搭配各頁瀏覽量看「看了但沒動手」的頁面。
- 中斷感：`confirm_open` 對 `confirm_cancel`、`api_error` 依 `api` + `code`、`load_error`、`slow_boot`。
- 入口：Umami 內建的進入頁 / 離開頁報表。
