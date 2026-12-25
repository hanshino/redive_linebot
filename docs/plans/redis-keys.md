# Redis key 命名統一：規則與搬移計畫

狀態：提案（2026-12-26）。命名規則已確認；實際改名等 `app/` 測試檔轉成 TypeScript 後再分批進行。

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

落實方式：`redisKeys.ts` 附一個測試，檢查每個產生器的輸出都符合格式；另加一條 lint 規則，禁止把字串或樣板字串直接當作 `redis.*` 的 key。

## 對照表

「換法」的 A、B、C 見下一節。

### 不改名

| key                                 | TTL                    | 說明                                           |
| ----------------------------------- | ---------------------- | ---------------------------------------------- |
| `auth:session:<hash>`               | 30 天                  | 登入狀態                                       |
| `profile:<userId>`                  | 30 分（備援名稱 1 分） |                                                |
| `user:<userId>`                     | 無                     | user 表的 id，不會變                           |
| `alias:<別名>`                      | 7 天                   | 管理員設定的資料，不是快取                     |
| `rate-limit:<userId>`               | 0.5 秒                 |                                                |
| `achievement:tracked:<userId>:<id>` | 舊資料                 | 只讀，供搬進資料庫用                           |
| `bot:native:v1:line:<type>:<id>`    | 1 小時                 | 對話狀態                                       |
| `group:session:<id>`                | 1 小時                 | AI 對話紀錄；樣板從 config 移到 `redisKeys.ts` |

### 統計

| 現在                            | 之後                             | TTL               | 換法                                     |
| ------------------------------- | -------------------------------- | ----------------- | ---------------------------------------- |
| `GuildCount_<日>`               | `stats:guild-count`              | 1 小時            | #915 已完成                              |
| `UserCount_<日>`                | `stats:user-count`               | 原本無，改 1 小時 | #915 已完成                              |
| `CustomerOrder_<日>`            | `stats:custom-command-count`     | 1 小時            | #915 已完成                              |
| `SpeakTimes_<日>`               | `stats:speak-count`              | 1 小時            | #915 已完成                              |
| `GuildData_<userId>`            | `stats:user-groups:<userId>`     | 1 小時            | A                                        |
| `SpeakTimes_<分鐘>`             | `traffic:speak:<分鐘>`           | 1 小時            | A                                        |
| `OnlinePeople_<分鐘>`           | `traffic:online:<分鐘>`          | 1 小時            | A                                        |
| `PersonTraffic_<userId>_<分鐘>` | `traffic:person:<userId>:<分鐘>` | 1 天              | A                                        |
| `SignRecord_<sign>`             | 移除                             | 無，累計值        | 讀寫端與 `/traffic` 指令一併移除，不搬移 |

### 群組、LINE、指令

| 現在                                | 之後                                                          | TTL                    | 換法 |
| ----------------------------------- | ------------------------------------------------------------- | ---------------------- | ---- |
| `GuildConfig_<gid>`                 | `group:config:<gid>`                                          | 1 小時                 | A    |
| `DiscordWebhook_<gid>`              | `group:discord-webhook:<gid>`                                 | 1 小時                 | A    |
| `Sender_<gid>`                      | `group:sender:<gid>`                                          | 1 分                   | A    |
| `latestGroupUser:<gid>`             | `group:speakers:<gid>`                                        | 無，只留 30 分內的成員 | A    |
| `LINE_GROUP_MEMBER_COUNT_<gid>`     | `group:member-count:<gid>`                                    | 10 分                  | A    |
| `<gid>_summary`                     | `line:group-summary:<gid>`                                    | 1 分                   | A    |
| `<gid>_count`                       | `line:group-count:<gid>`                                      | 1 分                   | A    |
| `GroupMemberProfile_<gid>_<uid>`    | `line:member-profile:<gid>:<uid>`                             | 1 小時                 | A    |
| `JOB_USERDATA_<uid>`                | `event:user:<uid>`                                            | 10 分                  | A    |
| `CustomerOrder_<sourceId>_<status>` | `custom-command:list:<sourceId>:<status>`，不分狀態時為 `all` | 1 小時                 | A    |
| `GlobalOrders`                      | `global-command:list`                                         | 1 小時                 | A    |
| `adminList`                         | `admin:list`                                                  | 1 小時                 | A    |
| `Postback_<uid>_<action>`           | `postback:cooldown:<uid>:<action>`                            | 冷卻秒數               | B    |

### 遊戲

| 現在                                    | 之後                                     | TTL                        | 換法                       |
| --------------------------------------- | ---------------------------------------- | -------------------------- | -------------------------- |
| `GachaRank_<type>_<limit>_<named\|ids>` | `gacha:rank:<type>:<limit>:<named\|ids>` | 1 小時                     | A                          |
| `PrincessCharacterCount`                | `gacha:princess-count`                   | 1 分                       | A                          |
| `daily_gacha_<uid>_<MMDD>`              | `gacha:quota-used:<uid>:<MMDD>`          | 到當天結束                 | A，次數以資料庫為準        |
| `GachaCoolDown_<uid>[_<gid>]`           | `gacha:cooldown:<uid>[:<gid>]`           | 冷卻秒數                   | B                          |
| `AchievementRanking_v2`                 | `achievement:ranking:v2`                 | 1 小時                     | A                          |
| `playerEquipment:<uid>`                 | `equipment:player:<uid>`                 | 1 小時                     | A                          |
| `equipment:<id>`                        | 刪除                                     |                            | 只有刪除，沒有任何地方寫入 |
| `BattleConfig_<gid>`                    | `guild-battle:config:<gid>`              | 15 分                      | A                          |
| `FinishList_<gid>`                      | `guild-battle:list-cooldown:<gid>`       | 30 秒                      | B                          |
| `worldboss-v2:<uid>`                    | `world-boss:cooldown:<uid>`              | 5 秒                       | B                          |
| `atm:<transferId>`                      | `stone:transfer:<transferId>`            | `trade.transfer_countdown` | B                          |
| `jankenDecide:<matchId>:<uid>`          | `janken:choice:<matchId>:<uid>`          | 1 小時                     | C                          |
| `jankenDecide:escrow:<matchId>:<uid>`   | `janken:escrow-lock:<matchId>:<uid>`     | 1 小時                     | C                          |
| `jankenDecide:escrow:pending`           | `janken:escrow-pending`                  | 無，待退款清單             | C                          |
| `jankenDecide:resolve:<matchId>`        | `janken:resolve-lock:<matchId>`          | 1 分                       | C                          |
| `jankenChallenge:<gid>:<holder>`        | `janken:challenge:<gid>:<holder>`        | 10 分                      | B                          |

### 聊天經驗、廣播、佇列

| 現在                         | 之後                        | TTL          | 換法        |
| ---------------------------- | --------------------------- | ------------ | ----------- |
| `CHAT_USER_STATE_<uid>`      | `chat:user-state:<uid>`     | 10 分        | A           |
| `CHAT_USER_LAST_GROUP_<uid>` | `chat:last-group:<uid>`     | 1 天         | C           |
| `CHAT_TOUCH_TIMESTAMP_<uid>` | `chat:last-message:<uid>`   | 2 天         | C           |
| `CHAT_EXP_RECORD`            | `chat:exp-queue`            | 無，佇列     | C           |
| `CHAT_XP_PAUSED`             | `chat:exp-paused`           | 無，手動開關 | C           |
| `CHAT_GLOBAL_RATE`           | `chat:exp-rate`             | 無，手動設定 | C           |
| `TOPIC_ANALYSIS_RECORD`      | `topic:message-queue`       | 無，佇列     | C           |
| `TOPIC_ANALYSIS_PAUSED`      | `topic:paused`              | 無，手動開關 | C           |
| `ChatBotEvent`               | `event:queue`               | 無，佇列     | C           |
| `CleanUpMembers`             | `group:member-audit-queue`  | 無，佇列     | C           |
| `BROADCAST_QUEUE_<id>`       | `broadcast:queue:<id>`      | 1 天         | C           |
| `BROADCAST_DRAIN_LOCK_<id>`  | `broadcast:drain-lock:<id>` | 10 秒        | C，跟著佇列 |
| `REPLY_TOKEN_QUEUE_<id>`     | `reply-token:queue:<id>`    | 55 秒        | B           |

## 換法

合併到 main 會自動部署，而且 bot 與 worker 不會同時換版。短時間內新舊版本會並存，所以部署前搬一次還不夠：舊版可能在搬完後又寫入舊 key。

**A. 直接換。** 新 key 沒有值就重新計算，舊 key 到期自己消失。`latestGroupUser:*` 沒有 TTL，換完後要刪除。

**B. 直接換，接受一次性失效。** 部署當下的冷卻會重置、尚未確認的轉帳與擂台挑戰要重來。

**C. 需要過渡。**

- **佇列**：寫入端只寫新 key；讀取端先清空舊 key 再讀新 key。確認舊佇列為空後，下一個 PR 移除舊 key。廣播佇列要過渡滿 1 天，因為它靠群組下次有人說話才送出。
- **猜拳**：不做雙讀，在離峰時段部署。部署當下進行中的對戰作廢，押注約 2 小時後退還。退款排程仍要同時處理新舊兩份待退款清單，否則舊清單裡的押注不會退還；已結算的場次會先查 `janken_records`，所以不會重複退款。
- **最後發言時間、最後所在群組**：新 key 沒有值時讀舊 key，分別過渡 2 天與 1 天。最後發言時間漏讀，會被當成沉默超過 2 天，在有沉默加成的天氣下給到最高倍率。
- **手動開關與倍率**：部署前先查 production 有沒有設定。有的話先寫好新 key 再部署；沒有就直接換。

## 分批

1. **基礎**：新增 `redisKeys.ts`、格式測試與 lint 規則。key 字串先原樣搬進去，不改名。
2. **A 與 B 類**：改名。
3. **佇列與聊天經驗**：加過渡讀取。
4. **猜拳**：獨立 PR，因為牽涉女神石。
5. **收尾**：移除過渡程式，清掉 production 上沒有 TTL 的舊 key。

第 1 批完成後，key 都集中在一個檔案，後面每批的改動範圍會小很多。

任何對 production Redis 的寫入或刪除（設定新開關、`RENAME`、清除舊 key）都要先逐項取得核可。

## 已決定（2026-12-26）

- `SignRecord_*` 不再需要，連同讀寫端移除。
- 猜拳改名不保留部署當下進行中的對戰。
