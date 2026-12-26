# Redis key 命名統一：規則與搬移計畫

狀態：已完成（2026-12-26）。所有 key 都照規則命名，集中在 `app/src/util/redisKeys.ts`。

盤點來源是 `app/src`、`app/bin`、`app/scripts` 的程式碼，沒有比對 production 實際存在的 key。

## 規則

`<領域>:<用途>[:<id>...]`

1. 全小寫，冒號分段，段內用 `-`。id 保留原樣（LINE id 有大寫）。
2. 固定的部分在前，變動的 id 一律放最後，範圍大的在前（群組 → 玩家）。
3. 領域本身就是用途時可省略用途：`profile:<userId>`、`alias:<別名>`。
4. 佇列、鎖、冷卻的用途要看得出來：`-queue`、`-lock`、`cooldown`。
5. 內容格式改版時，在用途後加 `v<n>`。
6. 每個 key 都要有 TTL；刻意不設的，在 key 的定義旁註明原因。
7. 所有 key 由 `app/src/util/redisKeys.ts` 產生，其他檔案不寫 key 字串。`config/default.json` 的 `redis.keys`、`redis.prefix` 移除。

落實方式：`__tests__/util/redisKeys.test.ts` 固定每個 key 的名稱並檢查格式；lint 規則 `arch/no-inline-redis-key` 禁止在其他檔案拼 key。`scripts/seed-local.js` 不受 lint 檢查，改到它用的 key（成就與轉蛋排行、`line:*`）時要一起改。

## 對照表

### 不改名

| key                                 | TTL                    | 說明                       |
| ----------------------------------- | ---------------------- | -------------------------- |
| `auth:session:<hash>`               | 30 天                  | 登入狀態                   |
| `profile:<userId>`                  | 30 分（備援名稱 1 分） |                            |
| `user:<userId>`                     | 無                     | user 表的 id，不會變       |
| `alias:<別名>`                      | 7 天                   | 管理員設定的資料，不是快取 |
| `rate-limit:<userId>`               | 0.5 秒                 | 沒有 userId 時用聊天室 id  |
| `achievement:tracked:<userId>:<id>` | 舊資料                 | 只讀，供搬進資料庫用       |
| `bot:native:v1:line:<type>:<id>`    | 1 小時                 | 對話狀態                   |
| `group:session:<id>`                | 3 小時                 | AI 對話紀錄                |
| `ai:reply-count:<userId>`           | 3 小時                 | 這個人用掉的 AI 回覆次數   |
| `ai:privacy-notice:<userId>`        | 180 天                 | 已提醒過私訊會交給 AI      |

### 群組、LINE、指令

| 之前                                | 之後                                                          | TTL                    |
| ----------------------------------- | ------------------------------------------------------------- | ---------------------- |
| `GuildConfig_<gid>`                 | `group:config:<gid>`                                          | 1 小時                 |
| `DiscordWebhook_<gid>`              | `group:discord-webhook:<gid>`                                 | 1 小時                 |
| `Sender_<gid>`                      | `group:sender:<gid>`                                          | 1 分                   |
| `latestGroupUser:<gid>`             | `group:speakers:<gid>`                                        | 無，只留 30 分內的成員 |
| `LINE_GROUP_MEMBER_COUNT_<gid>`     | `group:member-count:<gid>`                                    | 10 分                  |
| `<gid>_summary`                     | `line:group-summary:<gid>`                                    | 1 分                   |
| `<gid>_count`                       | `line:group-count:<gid>`                                      | 1 分                   |
| `GroupMemberProfile_<gid>_<uid>`    | `line:member-profile:<gid>:<uid>`                             | 1 小時                 |
| `JOB_USERDATA_<uid>`                | `event:user:<uid>`                                            | 10 分                  |
| `CustomerOrder_<sourceId>_<status>` | `custom-command:list:<sourceId>:<status>`，不分狀態時為 `all` | 1 小時                 |
| `GlobalOrders`                      | `global-command:list`                                         | 1 小時                 |
| `adminList`                         | `admin:list`                                                  | 1 小時                 |
| `Postback_<uid>_<action>`           | `postback:cooldown:<uid>:<action>`                            | 冷卻秒數               |

### 遊戲

| 之前                                  | 之後                                 | TTL                        |
| ------------------------------------- | ------------------------------------ | -------------------------- |
| `GachaRank_<type>_10_named`           | `gacha:rank:<type>`                  | 1 小時                     |
| `PrincessCharacterCount`              | `gacha:princess-count`               | 1 分                       |
| `daily_gacha_<uid>_<MMDD>`            | `gacha:quota-used:<uid>:<MMDD>`      | 到當天結束                 |
| `GachaCoolDown_<uid>[_<gid>]`         | `gacha:cooldown:<uid>[:<gid>]`       | 冷卻秒數                   |
| `AchievementRanking_v2`               | `achievement:ranking:v2`             | 1 小時                     |
| `playerEquipment:<uid>`               | `equipment:player:<uid>`             | 1 小時                     |
| `BattleConfig_<gid>`                  | `guild-battle:config:<gid>`          | 15 分                      |
| `FinishList_<gid>`                    | `guild-battle:list-cooldown:<gid>`   | 30 秒                      |
| `worldboss-v2:<uid>`                  | `world-boss:cooldown:<uid>`          | 5 秒                       |
| `atm:<transferId>`                    | `stone:transfer:<transferId>`        | `trade.transfer_countdown` |
| `jankenDecide:<matchId>:<uid>`        | `janken:choice:<matchId>:<uid>`      | 1 小時                     |
| `jankenDecide:escrow:<matchId>:<uid>` | `janken:escrow-lock:<matchId>:<uid>` | 1 小時                     |
| `jankenDecide:escrow:pending`         | `janken:escrow-pending`              | 無，待退款清單             |
| `jankenDecide:resolve:<matchId>`      | `janken:resolve-lock:<matchId>`      | 1 分                       |
| `jankenChallenge:<gid>:<holder>`      | `janken:challenge:<gid>:<holder>`    | 10 分                      |

### 聊天經驗、廣播、佇列

| 之前                         | 之後                        | TTL          |
| ---------------------------- | --------------------------- | ------------ |
| `CHAT_USER_STATE_<uid>`      | `chat:user-state:<uid>`     | 10 分        |
| `CHAT_USER_LAST_GROUP_<uid>` | `chat:last-group:<uid>`     | 1 天         |
| `CHAT_TOUCH_TIMESTAMP_<uid>` | `chat:last-message:<uid>`   | 2 天         |
| `CHAT_EXP_RECORD`            | `chat:exp-queue`            | 無，佇列     |
| `CHAT_XP_PAUSED`             | `chat:exp-paused`           | 無，手動開關 |
| `CHAT_GLOBAL_RATE`           | `chat:exp-rate`             | 無，手動設定 |
| `TOPIC_ANALYSIS_RECORD`      | `topic:message-queue`       | 無，佇列     |
| `TOPIC_ANALYSIS_PAUSED`      | `topic:paused`              | 無，手動開關 |
| `ChatBotEvent`               | `event:queue`               | 無，佇列     |
| `CleanUpMembers`             | `group:member-audit-queue`  | 無，佇列     |
| `BROADCAST_QUEUE_<id>`       | `broadcast:queue:<id>`      | 1 天         |
| `BROADCAST_DRAIN_LOCK_<id>`  | `broadcast:drain-lock:<id>` | 10 秒        |
| `REPLY_TOKEN_QUEUE_<id>`     | `reply-token:queue:<id>`    | 55 秒        |

## 改名時怎麼搬資料

合併到 main 會自動部署，bot 與 worker 不會同時換版，短時間內新舊版本並存。所以由程式自己搬，不靠部署前手動改 production：

- bot 與 worker 啟動時各跑一次 `moveOldKeys`，跑完才開始接請求、跑排程。最後啟動的那個，一定在兩個舊程式都停止之後才跑，所以舊版寫的資料不會漏掉。
- 快取直接刪掉舊名稱，用到時再從資料庫重建。搬快取的話，剛失效的舊內容可能又跑回來。
- 猜拳的 key 只由 bot 搬。worker 啟動時舊的 bot 可能還在服務，同一場的兩把賭金鎖若一把搬了、一把沒搬，玩家可能被重複扣注。
- 其他資料：新名稱還不存在就用 `RENAME`，內容與 TTL 都保留。
- 新名稱已經存在時，字串以新的為準；佇列與 sorted set 會併入舊的內容。每個 key 的搬移都是一個 Lua 腳本，不會搬到一半。
- production 確認沒有舊名稱後，搬移程式就移除（2026-12-26 已移除）。以後再改名，可以從 PR #921 拿回 `app/src/service/RedisKeyMove.ts`；它 log 的搬移數量在並行時會少算，要改成先等結果再累加。

注意：改名之後不能直接 revert，舊版程式讀不到新名稱下的資料。

## 已決定（2026-12-26）

- `SignRecord_*` 不再需要，連同讀寫端移除。
- 統計功能沒有人使用，整組移除，所以 `stats:*`、`GuildData_*`、`SpeakTimes_*`、`OnlinePeople_*`、`PersonTraffic_*` 不用改名。
- 原本打算雙讀新舊 key 過渡兩天、猜拳放棄進行中的對戰，後來改成啟動時搬移，兩者都不需要了。
- `getCollectedRank` 只剩公開排行在用，選項移除，key 只留榜別。
