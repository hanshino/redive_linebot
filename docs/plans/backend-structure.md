# 後端資料夾結構

狀態：2026-12-26 已搬完。規則的現行定義在 `app/eslint/architecture.js`，本文件保留當時的對照表，方便用舊路徑找檔案。2026-12-27 又統一過一次檔名（service 只剩 `XxxService` 與 camelCase、跨領域的 controller 輔助模組搬到 `controller/common/`），下面的規則 4 與對照表是那之前的狀態。路徑都相對於 `app/`。

## 規則

1. `src/<層>/<領域>/<檔案>.ts`。每一層共用下面的領域清單，新增領域要先改清單。
2. 層根目錄只放跨領域的檔案：`router/{api,admin,socket}.ts`、`model/{queryBuilder,schema.generated}.ts`、`schema/index.ts`。另外保留 `templates/common/` 與 `schema/common/`。
3. `util/`、`lib/`、`middleware/`、`bin/` 不分領域，位置不變。
4. 檔名：
   - controller：`XxxController`；handler：`XxxHandler`；router：`xxxRouter`。
   - service：PascalCase，通常是 `XxxService`，也允許 `StoneLedger`、`AchievementEngine` 這種領域名詞。
   - model：資料的概念名稱，不加 `Model` 後綴。
   - 只有函式或常數的輔助模組：camelCase。
   - 領域資料夾內不用 `index.ts` 轉出口（`templates/user/me/` 例外）。
5. 單元測試放在受測模組旁的 `__tests__/`，檔名是 `<模組>[.<主題>].test.ts`。頂層 `__tests__/` 只留 API、migration、seeds、eslint、進入點測試，以及 setup 與 helpers。
6. 這次只搬檔、改名、更新 import，不改邏輯。

## 領域清單

| 領域           | 內容                                      |
| -------------- | ----------------------------------------- |
| `achievement`  | 成就、稱號                                |
| `ai`           | Gemini 對話、提及觸發                     |
| `character`    | 公主連結角色資料、升星                    |
| `chatlevel`    | 說話經驗、轉生、試煉、天氣、經驗歷程      |
| `command`      | 指令路由、自訂指令、全域指令、別名、說明  |
| `gacha`        | 轉蛋、卡池、自動轉蛋                      |
| `group`        | 群組、群組設定、群組發言統計              |
| `guildbattle`  | 公會戰                                    |
| `inventory`    | 背包、裝備                                |
| `janken`       | 猜拳、自動配對、賽季                      |
| `job`          | 職業、小遊戲等級                          |
| `market`       | 轉帳入口、公開市場、私下交易              |
| `quest`        | 每日任務、每日配給                        |
| `race`         | 賽跑                                      |
| `stone`        | 女神石帳本、轉帳、女神石商店              |
| `subscription` | 訂閱、優惠券、贊助、支持榜                |
| `system`       | 管理員、公告、圖片、LIFF、LINE 事件、清理 |
| `topic`        | 文字雲                                    |
| `user`         | 個人頁、登入、簽到、排行、偏好設定        |
| `worldboss`    | 世界王                                    |
| `yearrecap`    | 年度回顧                                  |

## 原始碼對照

### achievement

| 舊                                              | 新                                              |
| ----------------------------------------------- | ----------------------------------------------- |
| controller/application/AchievementController.ts | controller/achievement/AchievementController.ts |
| controller/application/unlockNotice.ts          | controller/achievement/unlockNotice.ts          |
| handler/Achievement/index.ts                    | handler/achievement/AchievementHandler.ts       |
| service/AchievementEngine.ts                    | service/achievement/AchievementEngine.ts        |
| service/AchievementService.ts                   | service/achievement/AchievementService.ts       |
| service/achievementNotifier.ts                  | service/achievement/achievementNotifier.ts      |
| service/achievementPublicView.ts                | service/achievement/achievementPublicView.ts    |
| service/TitleDeliveryService.ts                 | service/achievement/TitleDeliveryService.ts     |
| model/application/Achievement.ts                | model/achievement/Achievement.ts                |
| model/application/AchievementCategory.ts        | model/achievement/AchievementCategory.ts        |
| model/application/AchievementTracking.ts        | model/achievement/AchievementTracking.ts        |
| model/application/AchievementUserLock.ts        | model/achievement/AchievementUserLock.ts        |
| model/application/UserAchievement.ts            | model/achievement/UserAchievement.ts            |
| model/application/UserAchievementProgress.ts    | model/achievement/UserAchievementProgress.ts    |
| model/application/Title.ts                      | model/achievement/Title.ts                      |
| model/application/UserTitle.ts                  | model/achievement/UserTitle.ts                  |
| templates/application/Achievement.ts            | templates/achievement/Achievement.ts            |

### ai

| 舊                                               | 新                                      |
| ------------------------------------------------ | --------------------------------------- |
| controller/application/OpenaiController.ts       | controller/ai/OpenaiController.ts       |
| controller/application/ConversationController.ts | controller/ai/ConversationController.ts |

### character

| 舊                                      | 新                                          |
| --------------------------------------- | ------------------------------------------- |
| controller/princess/character.ts        | controller/character/CharacterController.ts |
| handler/Character/index.ts              | handler/character/CharacterHandler.ts       |
| service/CharacterService.ts             | service/character/CharacterService.ts       |
| model/princess/character/UnitProfile.ts | model/character/UnitProfile.ts              |
| model/princess/character/index.ts       | model/character/Character.ts                |
| templates/princess/Character.ts         | templates/character/Character.ts            |

### chatlevel

| 舊                                              | 新                                                        |
| ----------------------------------------------- | --------------------------------------------------------- |
| controller/application/ChatLevelController.ts   | controller/chatlevel/ChatLevelController.ts               |
| controller/application/WeatherController.ts     | controller/chatlevel/WeatherController.ts                 |
| handler/ChatLevel/index.ts                      | handler/chatlevel/ChatLevelHandler.ts                     |
| handler/Prestige/index.ts                       | handler/chatlevel/PrestigeHandler.ts                      |
| handler/Weather/index.ts                        | handler/chatlevel/WeatherHandler.ts                       |
| handler/XpHistory/index.ts                      | handler/chatlevel/XpHistoryHandler.ts                     |
| service/ChatLevelRankingService.ts              | service/chatlevel/ChatLevelRankingService.ts              |
| service/ChatWeatherService.ts                   | service/chatlevel/ChatWeatherService.ts                   |
| service/PrestigeService.ts                      | service/chatlevel/PrestigeService.ts                      |
| service/PrestigeRollbackService.ts              | service/chatlevel/PrestigeRollbackService.ts              |
| service/TrialExpiryService.ts                   | service/chatlevel/TrialExpiryService.ts                   |
| service/trialReward.ts                          | service/chatlevel/trialReward.ts                          |
| service/XpHistoryService.ts                     | service/chatlevel/XpHistoryService.ts                     |
| service/chatUserState.ts                        | service/chatlevel/chatUserState.ts                        |
| service/chatXp/catchupMult.ts                   | service/chatlevel/chatXp/catchupMult.ts                   |
| service/chatXp/computeEventXp.ts                | service/chatlevel/chatXp/computeEventXp.ts                |
| service/chatXp/cooldownTable.ts                 | service/chatlevel/chatXp/cooldownTable.ts                 |
| service/chatXp/diminishTier.ts                  | service/chatlevel/chatXp/diminishTier.ts                  |
| service/chatXp/groupBonus.ts                    | service/chatlevel/chatXp/groupBonus.ts                    |
| service/chatXp/ingest.ts                        | service/chatlevel/chatXp/ingest.ts                        |
| service/chatXp/levelMilestones.ts               | service/chatlevel/chatXp/levelMilestones.ts               |
| service/chatXp/perMsgXp.ts                      | service/chatlevel/chatXp/perMsgXp.ts                      |
| service/chatXp/pipeline.ts                      | service/chatlevel/chatXp/pipeline.ts                      |
| service/chatXp/queue.ts                         | service/chatlevel/chatXp/queue.ts                         |
| service/chatXp/retention.ts                     | service/chatlevel/chatXp/retention.ts                     |
| service/chatXp/trialAndPermanent.ts             | service/chatlevel/chatXp/trialAndPermanent.ts             |
| service/chatXp/weatherConfig.ts                 | service/chatlevel/chatXp/weatherConfig.ts                 |
| service/chatXp/weatherEffects.ts                | service/chatlevel/chatXp/weatherEffects.ts                |
| service/prestigeAnnouncement/Lv100CTA.ts        | service/chatlevel/prestigeAnnouncement/Lv100CTA.ts        |
| service/prestigeAnnouncement/Lv100NoTrialCTA.ts | service/chatlevel/prestigeAnnouncement/Lv100NoTrialCTA.ts |
| service/prestigeAnnouncement/Lv50CTA.ts         | service/chatlevel/prestigeAnnouncement/Lv50CTA.ts         |
| service/prestigeAnnouncement/TrialEnter.ts      | service/chatlevel/prestigeAnnouncement/TrialEnter.ts      |
| service/prestigeAnnouncement/_shared.ts         | service/chatlevel/prestigeAnnouncement/_shared.ts         |
| model/application/ChatDailyWeather.ts           | model/chatlevel/ChatDailyWeather.ts                       |
| model/application/ChatExpDaily.ts               | model/chatlevel/ChatExpDaily.ts                           |
| model/application/ChatExpEvent.ts               | model/chatlevel/ChatExpEvent.ts                           |
| model/application/ChatExpUnit.ts                | model/chatlevel/ChatExpUnit.ts                            |
| model/application/ChatLifetimeExp.ts            | model/chatlevel/ChatLifetimeExp.ts                        |
| model/application/ChatUserData.ts               | model/chatlevel/ChatUserData.ts                           |
| model/application/ChatUserDataLegacySnapshot.ts | model/chatlevel/ChatUserDataLegacySnapshot.ts             |
| model/application/PrestigeBlessing.ts           | model/chatlevel/PrestigeBlessing.ts                       |
| model/application/PrestigeTrial.ts              | model/chatlevel/PrestigeTrial.ts                          |
| model/application/UserBlessing.ts               | model/chatlevel/UserBlessing.ts                           |
| model/application/UserPrestigeHistory.ts        | model/chatlevel/UserPrestigeHistory.ts                    |
| model/application/UserPrestigeTrial.ts          | model/chatlevel/UserPrestigeTrial.ts                      |
| model/application/UserWeatherProtection.ts      | model/chatlevel/UserWeatherProtection.ts                  |
| templates/application/Prestige/Status.ts        | templates/chatlevel/PrestigeStatus.ts                     |
| templates/application/Weather.ts                | templates/chatlevel/Weather.ts                            |
| templates/application/XpHistory/Bubble.ts       | templates/chatlevel/XpHistoryBubble.ts                    |

### command

| 舊                                           | 新                                            |
| -------------------------------------------- | --------------------------------------------- |
| controller/application/CommandController.ts  | controller/command/CommandController.ts       |
| controller/application/AliasController.ts    | controller/command/AliasController.ts         |
| controller/application/CustomerOrder.ts      | controller/command/CustomerOrderController.ts |
| controller/application/GlobalOrders.ts       | controller/command/GlobalOrderController.ts   |
| controller/application/HelpController.ts     | controller/command/HelpController.ts          |
| controller/application/PostbackController.ts | controller/command/PostbackController.ts      |
| controller/application/orderReply.ts         | controller/command/orderReply.ts              |
| handler/CustomerOrder/index.ts               | handler/command/CustomerOrderHandler.ts       |
| handler/GlobalOrders/index.ts                | handler/command/GlobalOrderHandler.ts         |
| handler/Manual/index.ts                      | handler/command/ManualHandler.ts              |
| service/AliasService.ts                      | service/command/AliasService.ts               |
| service/CustomerOrderService.ts              | service/command/CustomerOrderService.ts       |
| service/GlobalOrderService.ts                | service/command/GlobalOrderService.ts         |
| service/ManualService.ts                     | service/command/ManualService.ts              |
| service/PostbackGuardService.ts              | service/command/PostbackGuardService.ts       |
| model/application/CustomerOrder.ts           | model/command/CustomerOrder.ts                |
| model/application/GlobalOrders.ts            | model/command/GlobalOrders.ts                 |
| templates/application/CustomerOrder/line.ts  | templates/command/CustomerOrder.ts            |
| templates/application/Order.ts               | templates/command/Order.ts                    |

### gacha

| 舊                                   | 新                                        |
| ------------------------------------ | ----------------------------------------- |
| controller/princess/gacha.ts         | controller/gacha/GachaController.ts       |
| handler/Gacha/index.ts               | handler/gacha/GachaHandler.ts             |
| handler/GachaBanner/index.ts         | handler/gacha/GachaBannerHandler.ts       |
| service/GachaBannerService.ts        | service/gacha/GachaBannerService.ts       |
| service/GachaPoolService.ts          | service/gacha/GachaPoolService.ts         |
| service/GachaRankService.ts          | service/gacha/GachaRankService.ts         |
| service/GachaService.ts              | service/gacha/GachaService.ts             |
| service/gachaDrawUtil.ts             | service/gacha/gachaDrawUtil.ts            |
| service/AutoGachaService.ts          | service/gacha/AutoGachaService.ts         |
| service/AutoGachaBackfillService.ts  | service/gacha/AutoGachaBackfillService.ts |
| model/princess/GachaBanner.ts        | model/gacha/GachaBanner.ts                |
| model/princess/GachaRecord.ts        | model/gacha/GachaRecord.ts                |
| model/princess/GachaRecordDetail.ts  | model/gacha/GachaRecordDetail.ts          |
| model/princess/gacha/index.ts        | model/gacha/GachaPool.ts                  |
| model/application/AutoGachaJobLog.ts | model/gacha/AutoGachaJobLog.ts            |
| templates/princess/gacha/line.ts     | templates/gacha/Gacha.ts                  |

### group

| 舊                                              | 新                                        |
| ----------------------------------------------- | ----------------------------------------- |
| controller/application/GroupConfig.ts           | controller/group/GroupConfigController.ts |
| controller/application/GroupStatusController.ts | controller/group/GroupStatusController.ts |
| controller/application/lineProfiles.ts          | controller/group/lineProfiles.ts          |
| handler/GroupAccess/index.ts                    | handler/group/GroupAccessHandler.ts       |
| handler/GroupConfig/index.ts                    | handler/group/GroupConfigHandler.ts       |
| handler/GroupRecord/index.ts                    | handler/group/GroupRecordHandler.ts       |
| handler/Guild/index.ts                          | handler/group/GuildHandler.ts             |
| service/GroupAccessService.ts                   | service/group/GroupAccessService.ts       |
| service/GroupConfigService.ts                   | service/group/GroupConfigService.ts       |
| service/GroupSpeakerService.ts                  | service/group/GroupSpeakerService.ts      |
| service/GuildService.ts                         | service/group/GuildService.ts             |
| service/GuildSessionService.ts                  | service/group/GuildSessionService.ts      |
| service/MemberAuditService.ts                   | service/group/MemberAuditService.ts       |
| model/application/Guild.ts                      | model/group/Guild.ts                      |
| model/application/GuildConfig.ts                | model/group/GuildConfig.ts                |
| model/application/MessageRecord.ts              | model/group/MessageRecord.ts              |
| model/platform/line.ts                          | model/group/GroupSpeakRecord.ts           |
| templates/application/Group/line.ts             | templates/group/Group.ts                  |

### guildbattle

| 舊                                 | 新                                              |
| ---------------------------------- | ----------------------------------------------- |
| controller/princess/battle.ts      | controller/guildbattle/GuildBattleController.ts |
| handler/GuildBattle/index.ts       | handler/guildbattle/GuildBattleHandler.ts       |
| service/GuildBattleService.ts      | service/guildbattle/GuildBattleService.ts       |
| model/princess/guild/battle.ts     | model/guildbattle/GuildBattleFinish.ts          |
| model/princess/guild/config.ts     | model/guildbattle/GuildBattleConfig.ts          |
| templates/princess/guild/battle.ts | templates/guildbattle/GuildBattle.ts            |

### inventory

| 舊                                   | 新                                          |
| ------------------------------------ | ------------------------------------------- |
| handler/Inventory/index.ts           | handler/inventory/InventoryHandler.ts       |
| handler/Equipment/admin.ts           | handler/inventory/EquipmentAdminHandler.ts  |
| handler/Equipment/player.ts          | handler/inventory/EquipmentPlayerHandler.ts |
| router/Inventory/index.ts            | router/inventory/inventoryRouter.ts         |
| router/Equipment/index.ts            | router/inventory/equipmentRouter.ts         |
| service/InventoryService.ts          | service/inventory/InventoryService.ts       |
| service/EquipmentService.ts          | service/inventory/EquipmentService.ts       |
| model/application/Inventory.ts       | model/inventory/Inventory.ts                |
| model/application/Equipment.ts       | model/inventory/Equipment.ts                |
| model/application/PlayerEquipment.ts | model/inventory/PlayerEquipment.ts          |

### janken

| 舊                                              | 新                                             |
| ----------------------------------------------- | ---------------------------------------------- |
| controller/application/JankenController.ts      | controller/janken/JankenController.ts          |
| handler/Janken/index.ts                         | handler/janken/JankenHandler.ts                |
| handler/JankenAutoMatch/index.ts                | handler/janken/JankenAutoMatchHandler.ts       |
| service/JankenAutoMatchOutboxService.ts         | service/janken/JankenAutoMatchOutboxService.ts |
| service/JankenAutoMatchPairing.ts               | service/janken/JankenAutoMatchPairing.ts       |
| service/JankenAutoMatchResultService.ts         | service/janken/JankenAutoMatchResultService.ts |
| service/JankenAutoMatchmakingService.ts         | service/janken/JankenAutoMatchmakingService.ts |
| service/JankenMatchService.ts                   | service/janken/JankenMatchService.ts           |
| service/JankenRewardService.ts                  | service/janken/JankenRewardService.ts          |
| service/JankenSeasonService.ts                  | service/janken/JankenSeasonService.ts          |
| service/JankenService.ts                        | service/janken/JankenService.ts                |
| service/JankenSettlementService.ts              | service/janken/JankenSettlementService.ts      |
| service/JankenStandingsService.ts               | service/janken/JankenStandingsService.ts       |
| model/application/JankenAutoFateLog.ts          | model/janken/JankenAutoFateLog.ts              |
| model/application/JankenAutoMatchOutbox.ts      | model/janken/JankenAutoMatchOutbox.ts          |
| model/application/JankenAutoMatchParticipant.ts | model/janken/JankenAutoMatchParticipant.ts     |
| model/application/JankenAutoMatchRun.ts         | model/janken/JankenAutoMatchRun.ts             |
| model/application/JankenDailyRewardLog.ts       | model/janken/JankenDailyRewardLog.ts           |
| model/application/JankenPairStats.ts            | model/janken/JankenPairStats.ts                |
| model/application/JankenRating.ts               | model/janken/JankenRating.ts                   |
| model/application/JankenRecords.ts              | model/janken/JankenRecords.ts                  |
| model/application/JankenResult.ts               | model/janken/JankenResult.ts                   |
| model/application/JankenSeason.ts               | model/janken/JankenSeason.ts                   |
| model/application/JankenSeasonSnapshot.ts       | model/janken/JankenSeasonSnapshot.ts           |
| model/application/JankenTitleCandidate.ts       | model/janken/JankenTitleCandidate.ts           |
| templates/application/Janken.ts                 | templates/janken/Janken.ts                     |

### job

| 舊                                      | 新                                 |
| --------------------------------------- | ---------------------------------- |
| controller/application/JobController.ts | controller/job/JobController.ts    |
| service/MinigameService.ts              | service/job/MinigameService.ts     |
| service/RPGCharacterService.ts          | service/job/RPGCharacterService.ts |
| model/application/MinigameLevel.ts      | model/job/MinigameLevel.ts         |
| model/application/MinigameLevelUnit.ts  | model/job/MinigameLevelUnit.ts     |
| templates/application/Job.ts            | templates/job/Job.ts               |

### market

| 舊                                               | 新                                          |
| ------------------------------------------------ | ------------------------------------------- |
| controller/application/MarketController.ts       | controller/market/MarketController.ts       |
| controller/application/PublicMarketController.ts | controller/market/PublicMarketController.ts |
| handler/Market/index.ts                          | handler/market/MarketHandler.ts             |
| handler/PublicMarket/index.ts                    | handler/market/PublicMarketHandler.ts       |
| handler/Trade/index.ts                           | handler/market/TradeHandler.ts              |
| router/Market/index.ts                           | router/market/marketRouter.ts               |
| router/PublicMarket/index.ts                     | router/market/publicMarketRouter.ts         |
| router/Trade/index.ts                            | router/market/tradeRouter.ts                |
| service/PublicMarketService.ts                   | service/market/PublicMarketService.ts       |
| service/TradeService.ts                          | service/market/TradeService.ts              |
| model/application/MarketDetail.ts                | model/market/MarketDetail.ts                |
| model/application/PublicMarket.ts                | model/market/PublicMarket.ts                |
| model/application/TradeHistory.ts                | model/market/TradeHistory.ts                |
| templates/application/Market.ts                  | templates/market/Market.ts                  |
| templates/application/PublicMarket.ts            | templates/market/PublicMarket.ts            |
| schema/application/MarketDetail.ts               | schema/market/MarketDetail.ts               |

### quest

| 舊                                         | 新                                   |
| ------------------------------------------ | ------------------------------------ |
| service/DailyQuestService.ts               | service/quest/DailyQuestService.ts   |
| service/DailyRationService.ts              | service/quest/DailyRationService.ts  |
| model/application/DailyQuest.ts            | model/quest/DailyQuest.ts            |
| model/application/DailyQuestBridgeState.ts | model/quest/DailyQuestBridgeState.ts |
| model/application/DailyQuestCompletion.ts  | model/quest/DailyQuestCompletion.ts  |
| model/application/DailyQuestJanken.ts      | model/quest/DailyQuestJanken.ts      |
| model/application/DailyQuestWeeklyClaim.ts | model/quest/DailyQuestWeeklyClaim.ts |

### race

| 舊                                       | 新                                   |
| ---------------------------------------- | ------------------------------------ |
| controller/application/RaceController.ts | controller/race/RaceController.ts    |
| handler/Race/index.ts                    | handler/race/RaceHandler.ts          |
| router/race.ts                           | router/race/raceRouter.ts            |
| service/RaceBoardService.ts              | service/race/RaceBoardService.ts     |
| service/RaceLifecycleService.ts          | service/race/RaceLifecycleService.ts |
| service/RaceService.ts                   | service/race/RaceService.ts          |
| service/raceConfig.ts                    | service/race/raceConfig.ts           |
| model/application/Race.ts                | model/race/Race.ts                   |
| model/application/RaceBet.ts             | model/race/RaceBet.ts                |
| model/application/RaceCharacter.ts       | model/race/RaceCharacter.ts          |
| model/application/RaceEvent.ts           | model/race/RaceEvent.ts              |
| model/application/RaceRunner.ts          | model/race/RaceRunner.ts             |
| templates/application/Race.ts            | templates/race/Race.ts               |

### stone

| 舊                                        | 新                                         |
| ----------------------------------------- | ------------------------------------------ |
| controller/princess/GodStoneShop/index.ts | controller/stone/GodStoneShopController.ts |
| handler/GodStoneShop/index.ts             | handler/stone/GodStoneShopHandler.ts       |
| router/GodStoneShop/index.ts              | router/stone/godStoneShopRouter.ts         |
| service/GodStoneShopService.ts            | service/stone/GodStoneShopService.ts       |
| service/StoneLedger.ts                    | service/stone/StoneLedger.ts               |
| service/StoneLedgerReconciliation.ts      | service/stone/StoneLedgerReconciliation.ts |
| service/StoneTransferService.ts           | service/stone/StoneTransferService.ts      |
| model/princess/GodStoneShop.ts            | model/stone/GodStoneShop.ts                |
| model/application/StoneLedger.ts          | model/stone/StoneLedger.ts                 |
| templates/princess/GodStoneShop.ts        | templates/stone/GodStoneShop.ts            |

### subscription

| 舊                                            | 新                                                   |
| --------------------------------------------- | ---------------------------------------------------- |
| controller/application/SubscribeController.ts | controller/subscription/SubscribeController.ts       |
| controller/application/CouponController.ts    | controller/subscription/CouponController.ts          |
| handler/Coupon/admin.ts                       | handler/subscription/CouponAdminHandler.ts           |
| handler/Sponsorship/index.ts                  | handler/subscription/SponsorshipHandler.ts           |
| handler/SupportRanking/index.ts               | handler/subscription/SupportRankingHandler.ts        |
| router/Coupon/index.ts                        | router/subscription/couponRouter.ts                  |
| router/Sponsorship.ts                         | router/subscription/sponsorshipRouter.ts             |
| service/CouponService.ts                      | service/subscription/CouponService.ts                |
| service/couponSchema.ts                       | service/subscription/couponSchema.ts                 |
| service/SponsorshipOwner.ts                   | service/subscription/SponsorshipOwner.ts             |
| service/SponsorshipService.ts                 | service/subscription/SponsorshipService.ts           |
| service/SubscribeCardCouponService.ts         | service/subscription/SubscribeCardCouponService.ts   |
| service/SubscribeCardExchangeService.ts       | service/subscription/SubscribeCardExchangeService.ts |
| service/SubscriptionService.ts                | service/subscription/SubscriptionService.ts          |
| service/SupportRankingService.ts              | service/subscription/SupportRankingService.ts        |
| model/application/CouponCode.ts               | model/subscription/CouponCode.ts                     |
| model/application/CouponUsedHistory.ts        | model/subscription/CouponUsedHistory.ts              |
| model/application/Sponsorship.ts              | model/subscription/Sponsorship.ts                    |
| model/application/SponsorshipAudit.ts         | model/subscription/SponsorshipAudit.ts               |
| model/application/SubscribeCard.ts            | model/subscription/SubscribeCard.ts                  |
| model/application/SubscribeCardCoupon.ts      | model/subscription/SubscribeCardCoupon.ts            |
| model/application/SubscribeJobLog.ts          | model/subscription/SubscribeJobLog.ts                |
| model/application/SubscribeUser.ts            | model/subscription/SubscribeUser.ts                  |

### system

| 舊                                                | 新                                           |
| ------------------------------------------------- | -------------------------------------------- |
| controller/application/AdminController.ts         | controller/system/AdminController.ts         |
| controller/application/AdvertisementController.ts | controller/system/AdvertisementController.ts |
| controller/application/ImageController.ts         | controller/system/ImageController.ts         |
| controller/application/SystemController.ts        | controller/system/SystemController.ts        |
| controller/lineEvent.ts                           | controller/system/LineEventController.ts     |
| handler/Announcement/index.ts                     | handler/system/AnnouncementHandler.ts        |
| handler/Image/index.ts                            | handler/system/ImageHandler.ts               |
| handler/Liff/index.ts                             | handler/system/LiffHandler.ts                |
| handler/NotFound/index.ts                         | handler/system/NotFoundHandler.ts            |
| router/Imgur/index.ts                             | router/system/imageRouter.ts                 |
| service/AdminService.ts                           | service/system/AdminService.ts               |
| service/AdvertisementService.ts                   | service/system/AdvertisementService.ts       |
| service/AnnouncementService.ts                    | service/system/AnnouncementService.ts        |
| service/BroadcastDrainService.ts                  | service/system/BroadcastDrainService.ts      |
| service/CleanupService.ts                         | service/system/CleanupService.ts             |
| service/MonthlyResetService.ts                    | service/system/MonthlyResetService.ts        |
| service/TaskLogService.ts                         | service/system/TaskLogService.ts             |
| service/botEvents/dequeue.ts                      | service/system/botEvents/dequeue.ts          |
| service/botEvents/event.ts                        | service/system/botEvents/event.ts            |
| service/botEvents/membership.ts                   | service/system/botEvents/membership.ts       |
| model/application/Admin.ts                        | model/system/Admin.ts                        |
| model/application/Advertisement.ts                | model/system/Advertisement.ts                |
| model/application/AnnounceModel.ts                | model/system/Announcement.ts                 |
| model/application/Task.ts                         | model/system/Task.ts                         |
| templates/application/Admin.ts                    | templates/system/Admin.ts                    |

### topic

| 舊                                  | 新                                  |
| ----------------------------------- | ----------------------------------- |
| controller/application/topic.ts     | controller/topic/TopicController.ts |
| handler/Topic/index.ts              | handler/topic/TopicHandler.ts       |
| model/application/TopicDaily.ts     | model/topic/TopicDaily.ts           |
| templates/application/TopicCloud.ts | templates/topic/TopicCloud.ts       |

### user

| 舊                                                 | 新                                          |
| -------------------------------------------------- | ------------------------------------------- |
| controller/application/StatusController.ts         | controller/user/StatusController.ts         |
| controller/application/AutoPreferenceController.ts | controller/user/AutoPreferenceController.ts |
| handler/AuthSession/index.ts                       | handler/user/AuthSessionHandler.ts          |
| handler/AutoPreference/index.ts                    | handler/user/AutoPreferenceHandler.ts       |
| handler/Me/index.ts                                | handler/user/MeHandler.ts                   |
| handler/Profile/index.ts                           | handler/user/ProfileHandler.ts              |
| handler/Ranking/index.ts                           | handler/user/RankingHandler.ts              |
| handler/Signin/index.ts                            | handler/user/SigninHandler.ts               |
| router/auth.ts                                     | router/user/authRouter.ts                   |
| service/AuthSessionService.ts                      | service/user/AuthSessionService.ts          |
| service/AutoPreferenceService.ts                   | service/user/AutoPreferenceService.ts       |
| service/PlayerStatusService.ts                     | service/user/PlayerStatusService.ts         |
| service/ProfileService.ts                          | service/user/ProfileService.ts              |
| service/RankingService.ts                          | service/user/RankingService.ts              |
| service/SigninService.ts                           | service/user/SigninService.ts               |
| service/TodayService.ts                            | service/user/TodayService.ts                |
| model/application/UserModel.ts                     | model/user/User.ts                          |
| model/application/UserAutoPreference.ts            | model/user/UserAutoPreference.ts            |
| model/application/SigninLedger.ts                  | model/user/SigninLedger.ts                  |
| templates/application/Me/Profile.ts                | templates/user/me/Profile.ts                |
| templates/application/Me/Progress.ts               | templates/user/me/Progress.ts               |
| templates/application/Me/Subscription.ts           | templates/user/me/Subscription.ts           |
| templates/application/Me/_shared.ts                | templates/user/me/_shared.ts                |
| templates/application/Me/index.ts                  | templates/user/me/index.ts                  |

### worldboss

| 舊                                            | 新                                              |
| --------------------------------------------- | ----------------------------------------------- |
| controller/application/WorldBossController.ts | controller/worldboss/WorldBossController.ts     |
| handler/WorldBoss/index.ts                    | handler/worldboss/worldBossApi.ts               |
| handler/WorldBoss/admin.ts                    | handler/worldboss/WorldBossAdminHandler.ts      |
| handler/WorldBoss/public.ts                   | handler/worldboss/WorldBossPublicHandler.ts     |
| router/WorldBoss/index.ts                     | router/worldboss/worldBossRouter.ts             |
| service/WorldBossAttackService.ts             | service/worldboss/WorldBossAttackService.ts     |
| service/WorldBossAutoAttackService.ts         | service/worldboss/WorldBossAutoAttackService.ts |
| service/WorldBossBattleService.ts             | service/worldboss/WorldBossBattleService.ts     |
| service/WorldBossCatalogService.ts            | service/worldboss/WorldBossCatalogService.ts    |
| service/WorldBossEffectService.ts             | service/worldboss/WorldBossEffectService.ts     |
| service/WorldBossSeasonService.ts             | service/worldboss/WorldBossSeasonService.ts     |
| service/worldBossConfig.ts                    | service/worldboss/worldBossConfig.ts            |
| model/application/WorldBoss.ts                | model/worldboss/WorldBoss.ts                    |
| model/application/WorldBossContribution.ts    | model/worldboss/WorldBossContribution.ts        |
| model/application/WorldBossRound.ts           | model/worldboss/WorldBossRound.ts               |
| model/application/WorldBossRoundEffect.ts     | model/worldboss/WorldBossRoundEffect.ts         |
| model/application/WorldBossScoreEvent.ts      | model/worldboss/WorldBossScoreEvent.ts          |
| model/application/WorldBossSeason.ts          | model/worldboss/WorldBossSeason.ts              |
| model/application/WorldBossSeasonBoss.ts      | model/worldboss/WorldBossSeasonBoss.ts          |
| model/application/WorldBossSeasonReward.ts    | model/worldboss/WorldBossSeasonReward.ts        |
| model/application/AutoWorldBossJobLog.ts      | model/worldboss/AutoWorldBossJobLog.ts          |
| templates/application/WorldBoss.ts            | templates/worldboss/WorldBoss.ts                |

### yearrecap

| 舊                                            | 新                                          |
| --------------------------------------------- | ------------------------------------------- |
| controller/application/YearRecapController.ts | controller/yearrecap/YearRecapController.ts |
| handler/YearRecap/index.ts                    | handler/yearrecap/YearRecapHandler.ts       |
| service/YearRecapService.ts                   | service/yearrecap/YearRecapService.ts       |
| service/yearRecapAssembly.ts                  | service/yearrecap/yearRecapAssembly.ts      |
| model/application/YearRecap.ts                | model/yearrecap/YearRecap.ts                |
| model/application/YearRecapSource.ts          | model/yearrecap/YearRecapSource.ts          |
| templates/application/YearRecap.ts            | templates/yearrecap/YearRecap.ts            |

### 其他

| 舊                                | 新                              |
| --------------------------------- | ------------------------------- |
| templates/princess/gacha/index.ts | （刪除，引用端改為直接 import） |
| handler/Equipment/index.ts        | （刪除，引用端改為直接 import） |
| handler/Coupon/index.ts           | （刪除，引用端改為直接 import） |
| schema/application/pagination.ts  | schema/common/pagination.ts     |

## 測試對照

| 舊                                                                               | 新                                                                                 |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **tests**/util/noInlineRedisKey.test.ts                                          | **tests**/eslint/noInlineRedisKey.test.ts                                          |
| src/**tests**/helpers/stones.ts                                                  | **tests**/helpers/stones.ts                                                        |
| src/**tests**/helpers/worldBossFixture.ts                                        | **tests**/helpers/worldBossFixture.ts                                              |
| **tests**/model/ChatExpUnitSeeder.test.ts                                        | **tests**/seeds/ChatExpUnitSeeder.test.ts                                          |
| **tests**/model/PrestigeBlessingsSeeder.test.ts                                  | **tests**/seeds/PrestigeBlessingsSeeder.test.ts                                    |
| **tests**/model/PrestigeTrialsSeeder.test.ts                                     | **tests**/seeds/PrestigeTrialsSeeder.test.ts                                       |
| **tests**/bin/AutoGacha.test.ts                                                  | bin/**tests**/AutoGacha.test.ts                                                    |
| bin/**tests**/BroadcastQueueDrainer.test.ts                                      | bin/**tests**/BroadcastQueueDrainer.clientReuse.test.ts                            |
| **tests**/bin/BroadcastQueueDrainer.test.ts                                      | bin/**tests**/BroadcastQueueDrainer.test.ts                                        |
| **tests**/bin/ChatExpEventsPrune.test.ts                                         | bin/**tests**/ChatExpEventsPrune.test.ts                                           |
| **tests**/bin/ChatExpUpdate.test.ts                                              | bin/**tests**/ChatExpUpdate.test.ts                                                |
| **tests**/bin/EventDequeue.drainHook.test.ts                                     | bin/**tests**/EventDequeue.drainHook.test.ts                                       |
| **tests**/bin/EventDequeue.handleChatExp.test.ts                                 | bin/**tests**/EventDequeue.handleChatExp.test.ts                                   |
| **tests**/bin/EventDequeue.handleTopicAnalysis.test.ts                           | bin/**tests**/EventDequeue.handleTopicAnalysis.test.ts                             |
| **tests**/bin/EventDequeue.lastGroup.test.ts                                     | bin/**tests**/EventDequeue.lastGroup.test.ts                                       |
| **tests**/bin/EventDequeue.saveReplyToken.test.ts                                | bin/**tests**/EventDequeue.saveReplyToken.test.ts                                  |
| **tests**/bin/TopicAnalysisUpdate.test.ts                                        | bin/**tests**/TopicAnalysisUpdate.test.ts                                          |
| **tests**/bin/TopicDailyPrune.test.ts                                            | bin/**tests**/TopicDailyPrune.test.ts                                              |
| **tests**/bin/TrialExpiryCheck.test.ts                                           | bin/**tests**/TrialExpiryCheck.test.ts                                             |
| **tests**/bin/YearRecapBuild.test.ts                                             | bin/**tests**/YearRecapBuild.test.ts                                               |
| **tests**/bin/rollback-prestige-system.test.ts                                   | bin/**tests**/rollback-prestige-system.test.ts                                     |
| **tests**/controller/OpenaiController.test.ts                                    | src/controller/ai/**tests**/OpenaiController.test.ts                               |
| src/controller/application/**tests**/ChatLevelController.cards.test.ts           | src/controller/chatlevel/**tests**/ChatLevelController.cards.test.ts               |
| src/controller/application/**tests**/ChatLevelController.queryRank.test.ts       | src/controller/chatlevel/**tests**/ChatLevelController.queryRank.test.ts           |
| src/controller/application/**tests**/ChatLevelController.sponsor.test.ts         | src/controller/chatlevel/**tests**/ChatLevelController.sponsor.test.ts             |
| src/controller/application/**tests**/ChatLevelController.test.ts                 | src/controller/chatlevel/**tests**/ChatLevelController.test.ts                     |
| src/controller/application/**tests**/WeatherController.api.test.ts               | src/controller/chatlevel/**tests**/WeatherController.api.test.ts                   |
| src/controller/application/**tests**/WeatherController.test.ts                   | src/controller/chatlevel/**tests**/WeatherController.test.ts                       |
| src/controller/application/**tests**/GlobalOrders.test.ts                        | src/controller/command/**tests**/GlobalOrderController.test.ts                     |
| src/controller/princess/**tests**/gacha.rankings.test.ts                         | src/controller/gacha/**tests**/GachaController.rankings.test.ts                    |
| src/controller/princess/**tests**/battle.test.ts                                 | src/controller/guildbattle/**tests**/GuildBattleController.test.ts                 |
| src/controller/application/**tests**/JankenController.match.test.ts              | src/controller/janken/**tests**/JankenController.match.test.ts                     |
| src/controller/application/**tests**/JobController.test.ts                       | src/controller/job/**tests**/JobController.test.ts                                 |
| src/controller/application/**tests**/MarketController.doTransfer.test.ts         | src/controller/market/**tests**/MarketController.doTransfer.test.ts                |
| src/controller/application/**tests**/SubscribeController.buyMonthCard.test.ts    | src/controller/subscription/**tests**/SubscribeController.buyMonthCard.test.ts     |
| src/controller/application/**tests**/SubscribeController.convert.test.ts         | src/controller/subscription/**tests**/SubscribeController.convert.test.ts          |
| src/controller/application/**tests**/SubscribeController.reconsent.test.ts       | src/controller/subscription/**tests**/SubscribeController.reconsent.test.ts        |
| src/controller/application/**tests**/SubscribeController.redeem.test.ts          | src/controller/subscription/**tests**/SubscribeController.redeem.test.ts           |
| src/controller/application/**tests**/SubscribeController.redeem.unit.test.ts     | src/controller/subscription/**tests**/SubscribeController.redeem.unit.test.ts      |
| src/controller/application/**tests**/topic.test.ts                               | src/controller/topic/**tests**/TopicController.test.ts                             |
| src/controller/application/**tests**/AutoPreferenceController.matchPrefs.test.ts | src/controller/user/**tests**/AutoPreferenceController.matchPrefs.test.ts          |
| **tests**/controller/AutoPreferenceController.test.ts                            | src/controller/user/**tests**/AutoPreferenceController.test.ts                     |
| src/controller/application/**tests**/WorldBossController.test.ts                 | src/controller/worldboss/**tests**/WorldBossController.test.ts                     |
| **tests**/controller/YearRecapController.test.ts                                 | src/controller/yearrecap/**tests**/YearRecapController.test.ts                     |
| **tests**/controller/PrestigeController.test.ts                                  | src/handler/chatlevel/**tests**/PrestigeHandler.test.ts                            |
| src/controller/application/**tests**/ManualController.test.ts                    | src/handler/command/**tests**/ManualHandler.test.ts                                |
| **tests**/controller/GachaBannerController.test.ts                               | src/handler/gacha/**tests**/GachaBannerHandler.test.ts                             |
| **tests**/controller/GroupConfigController.test.ts                               | src/handler/group/**tests**/GroupConfigHandler.test.ts                             |
| **tests**/controller/GroupRecordController.test.ts                               | src/handler/group/**tests**/GroupRecordHandler.test.ts                             |
| **tests**/controller/BattleSigninApi.test.ts                                     | src/handler/guildbattle/**tests**/GuildBattleHandler.signin.test.ts                |
| **tests**/controller/JankenApi.test.ts                                           | src/handler/janken/**tests**/JankenHandler.test.ts                                 |
| src/controller/princess/GodStoneShop/**tests**/handler.test.ts                   | src/handler/stone/**tests**/GodStoneShopHandler.test.ts                            |
| **tests**/handler/Coupon/admin.test.ts                                           | src/handler/subscription/**tests**/CouponAdminHandler.test.ts                      |
| **tests**/handler/Liff.test.ts                                                   | src/handler/system/**tests**/LiffHandler.test.ts                                   |
| src/handler/WorldBoss/**tests**/handlers.test.ts                                 | src/handler/worldboss/**tests**/WorldBossHandlers.test.ts                          |
| **tests**/middleware/alias.test.ts                                               | src/middleware/**tests**/alias.test.ts                                             |
| src/router/**tests**/apiError.test.ts                                            | src/middleware/**tests**/apiError.test.ts                                          |
| src/router/**tests**/groupAccess.test.ts                                         | src/middleware/**tests**/groupAccess.test.ts                                       |
| **tests**/model/queryBuilder.test.ts                                             | src/model/**tests**/queryBuilder.test.ts                                           |
| **tests**/model/UserAchievement.unlock.test.ts                                   | src/model/achievement/**tests**/UserAchievement.unlock.test.ts                     |
| **tests**/model/UserAchievementProgress.test.ts                                  | src/model/achievement/**tests**/UserAchievementProgress.test.ts                    |
| **tests**/model/ChatExpUnit.test.ts                                              | src/model/chatlevel/**tests**/ChatExpUnit.test.ts                                  |
| **tests**/service/chatXp/ChatUserData.finalMax.test.ts                           | src/model/chatlevel/**tests**/ChatUserData.finalMax.test.ts                        |
| src/model/application/**tests**/weatherModels.test.ts                            | src/model/chatlevel/**tests**/weatherModels.test.ts                                |
| **tests**/model/GachaBanner.allWithCharacterIds.test.ts                          | src/model/gacha/**tests**/GachaBanner.allWithCharacterIds.test.ts                  |
| src/model/platform/**tests**/line.test.ts                                        | src/model/group/**tests**/GroupSpeakRecord.test.ts                                 |
| src/model/application/**tests**/Inventory.test.ts                                | src/model/inventory/**tests**/Inventory.test.ts                                    |
| src/model/application/**tests**/JankenAutoMatch.models.unit.test.ts              | src/model/janken/**tests**/JankenAutoMatch.models.unit.test.ts                     |
| src/model/application/**tests**/JankenAutoMatchOutbox.test.ts                    | src/model/janken/**tests**/JankenAutoMatchOutbox.test.ts                           |
| src/model/application/**tests**/JankenAutoMatchParticipant.test.ts               | src/model/janken/**tests**/JankenAutoMatchParticipant.test.ts                      |
| src/model/application/**tests**/JankenAutoMatchRun.test.ts                       | src/model/janken/**tests**/JankenAutoMatchRun.test.ts                              |
| src/model/application/**tests**/JankenDailyRewardLog.test.ts                     | src/model/janken/**tests**/JankenDailyRewardLog.test.ts                            |
| src/model/application/**tests**/JankenRating.test.ts                             | src/model/janken/**tests**/JankenRating.test.ts                                    |
| **tests**/model/JankenRating.test.ts                                             | src/model/janken/**tests**/JankenRating.tiers.test.ts                              |
| src/model/application/**tests**/JankenRecords.trx.test.ts                        | src/model/janken/**tests**/JankenRecords.trx.test.ts                               |
| src/model/application/**tests**/JankenResult.trx.test.ts                         | src/model/janken/**tests**/JankenResult.trx.test.ts                                |
| src/model/application/**tests**/JankenSeason.test.ts                             | src/model/janken/**tests**/JankenSeason.test.ts                                    |
| src/model/application/**tests**/JankenSeasonSnapshot.test.ts                     | src/model/janken/**tests**/JankenSeasonSnapshot.test.ts                            |
| **tests**/model/UserModel.test.ts                                                | src/model/user/**tests**/User.test.ts                                              |
| src/model/application/**tests**/WorldBossModels.test.ts                          | src/model/worldboss/**tests**/WorldBossModels.test.ts                              |
| src/controller/princess/GodStoneShop/**tests**/api.test.ts                       | src/router/**tests**/api.test.ts                                                   |
| src/router/**tests**/jankenAutoMatchResult.test.ts                               | src/router/janken/**tests**/jankenAutoMatchResult.test.ts                          |
| src/router/**tests**/PublicMarket.test.ts                                        | src/router/market/**tests**/publicMarketRouter.test.ts                             |
| src/router/**tests**/ownerSponsorships.test.ts                                   | src/router/subscription/**tests**/ownerSponsorships.test.ts                        |
| src/router/**tests**/ownerSponsorshipsCreate.test.ts                             | src/router/subscription/**tests**/ownerSponsorshipsCreate.test.ts                  |
| src/controller/application/**tests**/SupportRankingController.test.ts            | src/router/subscription/**tests**/supportRanking.test.ts                           |
| src/router/**tests**/auth.test.ts                                                | src/router/user/**tests**/authRouter.test.ts                                       |
| src/service/**tests**/AchievementEngine.durableMarker.test.ts                    | src/service/achievement/**tests**/AchievementEngine.durableMarker.test.ts          |
| **tests**/service/AchievementEngine.test.ts                                      | src/service/achievement/**tests**/AchievementEngine.test.ts                        |
| src/service/**tests**/AchievementEngine.transactional.test.ts                    | src/service/achievement/**tests**/AchievementEngine.transactional.test.ts          |
| **tests**/service/achievementNotifier.test.ts                                    | src/service/achievement/**tests**/achievementNotifier.test.ts                      |
| src/service/**tests**/achievementPublicView.test.ts                              | src/service/achievement/**tests**/achievementPublicView.test.ts                    |
| **tests**/service/ai/AiResponder.test.ts                                         | src/service/ai/**tests**/AiResponder.test.ts                                       |
| **tests**/service/ai/ConversationLog.test.ts                                     | src/service/ai/**tests**/ConversationLog.test.ts                                   |
| **tests**/service/ai/GeminiPrompt.test.ts                                        | src/service/ai/**tests**/GeminiPrompt.test.ts                                      |
| src/service/**tests**/CharacterService.rankUp.test.ts                            | src/service/character/**tests**/CharacterService.rankUp.test.ts                    |
| src/service/**tests**/ChatWeatherService.test.ts                                 | src/service/chatlevel/**tests**/ChatWeatherService.test.ts                         |
| **tests**/service/PrestigeService.integration.test.ts                            | src/service/chatlevel/**tests**/PrestigeService.integration.test.ts                |
| **tests**/service/PrestigeService.test.ts                                        | src/service/chatlevel/**tests**/PrestigeService.test.ts                            |
| src/service/**tests**/XpHistoryService.buildDaily.test.ts                        | src/service/chatlevel/**tests**/XpHistoryService.buildDaily.test.ts                |
| src/service/**tests**/XpHistoryService.shape.test.ts                             | src/service/chatlevel/**tests**/XpHistoryService.shape.test.ts                     |
| **tests**/service/XpHistoryService.test.ts                                       | src/service/chatlevel/**tests**/XpHistoryService.test.ts                           |
| **tests**/util/chatUserState.test.ts                                             | src/service/chatlevel/**tests**/chatUserState.test.ts                              |
| **tests**/service/chatXp/catchupMult.test.ts                                     | src/service/chatlevel/chatXp/**tests**/catchupMult.test.ts                         |
| src/service/chatXp/**tests**/computeEventXp.test.ts                              | src/service/chatlevel/chatXp/**tests**/computeEventXp.test.ts                      |
| **tests**/service/chatXp/cooldownTable.test.ts                                   | src/service/chatlevel/chatXp/**tests**/cooldownTable.test.ts                       |
| **tests**/service/chatXp/diminishTier.test.ts                                    | src/service/chatlevel/chatXp/**tests**/diminishTier.test.ts                        |
| **tests**/service/chatXp/groupBonus.test.ts                                      | src/service/chatlevel/chatXp/**tests**/groupBonus.test.ts                          |
| **tests**/service/chatXp/perMsgXp.test.ts                                        | src/service/chatlevel/chatXp/**tests**/perMsgXp.test.ts                            |
| src/service/chatXp/**tests**/pipeline.alchemy.test.ts                            | src/service/chatlevel/chatXp/**tests**/pipeline.alchemy.test.ts                    |
| **tests**/service/chatXp/pipeline.lifecycle.test.ts                              | src/service/chatlevel/chatXp/**tests**/pipeline.lifecycle.test.ts                  |
| **tests**/service/chatXp/pipeline.test.ts                                        | src/service/chatlevel/chatXp/**tests**/pipeline.test.ts                            |
| src/service/chatXp/**tests**/pipeline.weather.test.ts                            | src/service/chatlevel/chatXp/**tests**/pipeline.weather.test.ts                    |
| **tests**/service/chatXp/trialAndPermanent.test.ts                               | src/service/chatlevel/chatXp/**tests**/trialAndPermanent.test.ts                   |
| src/service/chatXp/**tests**/weatherConfig.test.ts                               | src/service/chatlevel/chatXp/**tests**/weatherConfig.test.ts                       |
| src/service/chatXp/**tests**/weatherEffects.test.ts                              | src/service/chatlevel/chatXp/**tests**/weatherEffects.test.ts                      |
| **tests**/service/AliasService.test.ts                                           | src/service/command/**tests**/AliasService.test.ts                                 |
| **tests**/service/GachaRankService.test.ts                                       | src/service/gacha/**tests**/GachaRankService.test.ts                               |
| src/service/**tests**/GachaService.dailyDraw.test.ts                             | src/service/gacha/**tests**/GachaService.dailyDraw.test.ts                         |
| **tests**/service/GachaService.subscriptionBonus.test.ts                         | src/service/gacha/**tests**/GachaService.subscriptionBonus.test.ts                 |
| **tests**/service/GachaService.test.ts                                           | src/service/gacha/**tests**/GachaService.test.ts                                   |
| src/service/**tests**/GroupAccessService.test.ts                                 | src/service/group/**tests**/GroupAccessService.test.ts                             |
| **tests**/controller/GuildController.test.ts                                     | src/service/group/**tests**/GuildService.test.ts                                   |
| src/service/**tests**/JankenAutoMatchOutbox.test.ts                              | src/service/janken/**tests**/JankenAutoMatchOutboxService.test.ts                  |
| src/service/**tests**/JankenAutoMatchmakingService.eligibility.unit.test.ts      | src/service/janken/**tests**/JankenAutoMatchmakingService.eligibility.unit.test.ts |
| src/service/**tests**/JankenAutoMatchmakingService.execution.test.ts             | src/service/janken/**tests**/JankenAutoMatchmakingService.execution.test.ts        |
| src/service/**tests**/JankenAutoMatchmakingService.pairing.test.ts               | src/service/janken/**tests**/JankenAutoMatchmakingService.pairing.test.ts          |
| src/service/**tests**/JankenMatchService.test.ts                                 | src/service/janken/**tests**/JankenMatchService.test.ts                            |
| src/service/**tests**/JankenRewardService.test.ts                                | src/service/janken/**tests**/JankenRewardService.test.ts                           |
| **tests**/service/JankenSeasonPayout.test.ts                                     | src/service/janken/**tests**/JankenSeasonService.payout.test.ts                    |
| src/service/**tests**/JankenSeasonService.test.ts                                | src/service/janken/**tests**/JankenSeasonService.test.ts                           |
| **tests**/service/JankenService.arenaChallenge.test.ts                           | src/service/janken/**tests**/JankenService.arenaChallenge.test.ts                  |
| **tests**/service/JankenService.autoFate.test.ts                                 | src/service/janken/**tests**/JankenService.autoFate.test.ts                        |
| src/service/**tests**/JankenService.elo.test.ts                                  | src/service/janken/**tests**/JankenService.elo.test.ts                             |
| src/service/**tests**/JankenService.escrowRefund.test.ts                         | src/service/janken/**tests**/JankenService.escrowRefund.test.ts                    |
| src/service/**tests**/JankenService.settleCore.test.ts                           | src/service/janken/**tests**/JankenService.settleCore.test.ts                      |
| **tests**/service/JankenService.test.ts                                          | src/service/janken/**tests**/JankenService.test.ts                                 |
| src/service/**tests**/PublicMarketService.test.ts                                | src/service/market/**tests**/PublicMarketService.test.ts                           |
| **tests**/service/TradeService.test.ts                                           | src/service/market/**tests**/TradeService.test.ts                                  |
| src/service/**tests**/DailyQuestService.test.ts                                  | src/service/quest/**tests**/DailyQuestService.test.ts                              |
| src/service/**tests**/RaceService.placeBet.test.ts                               | src/service/race/**tests**/RaceService.placeBet.test.ts                            |
| **tests**/service/RaceService.settlement.test.ts                                 | src/service/race/**tests**/RaceService.settlement.test.ts                          |
| src/service/**tests**/RaceSimulation.test.ts                                     | src/service/race/**tests**/RaceService.simulation.test.ts                          |
| src/service/**tests**/StoneLedger.income.test.ts                                 | src/service/stone/**tests**/StoneLedger.income.test.ts                             |
| src/service/**tests**/StoneLedger.migration.test.ts                              | src/service/stone/**tests**/StoneLedger.migration.test.ts                          |
| src/service/**tests**/StoneLedger.test.ts                                        | src/service/stone/**tests**/StoneLedger.test.ts                                    |
| src/service/**tests**/CouponService.redeem.test.ts                               | src/service/subscription/**tests**/CouponService.redeem.test.ts                    |
| **tests**/service/CouponService.test.ts                                          | src/service/subscription/**tests**/CouponService.test.ts                           |
| src/service/**tests**/SponsorshipService.integration.test.ts                     | src/service/subscription/**tests**/SponsorshipService.integration.test.ts          |
| src/service/**tests**/SponsorshipService.test.ts                                 | src/service/subscription/**tests**/SponsorshipService.test.ts                      |
| src/service/**tests**/SubscribeCardCouponService.test.ts                         | src/service/subscription/**tests**/SubscribeCardCouponService.test.ts              |
| src/service/**tests**/SubscriptionService.entitlements.test.ts                   | src/service/subscription/**tests**/SubscriptionService.entitlements.test.ts        |
| **tests**/service/SubscriptionService.test.ts                                    | src/service/subscription/**tests**/SubscriptionService.test.ts                     |
| src/service/**tests**/SupportRankingService.test.ts                              | src/service/subscription/**tests**/SupportRankingService.test.ts                   |
| **tests**/schema/coupon.test.ts                                                  | src/service/subscription/**tests**/couponSchema.test.ts                            |
| src/service/**tests**/AuthSessionService.test.ts                                 | src/service/user/**tests**/AuthSessionService.test.ts                              |
| **tests**/service/RankingService.test.ts                                         | src/service/user/**tests**/RankingService.test.ts                                  |
| **tests**/service/SigninService.test.ts                                          | src/service/user/**tests**/SigninService.test.ts                                   |
| src/service/**tests**/TodayService.test.ts                                       | src/service/user/**tests**/TodayService.test.ts                                    |
| src/service/**tests**/WorldBossAttackService.test.ts                             | src/service/worldboss/**tests**/WorldBossAttackService.test.ts                     |
| src/service/**tests**/WorldBossBattleService.test.ts                             | src/service/worldboss/**tests**/WorldBossBattleService.test.ts                     |
| src/service/**tests**/WorldBossCatalogService.test.ts                            | src/service/worldboss/**tests**/WorldBossCatalogService.test.ts                    |
| src/service/**tests**/WorldBossSeasonService.test.ts                             | src/service/worldboss/**tests**/WorldBossSeasonService.test.ts                     |
| src/templates/application/Prestige/**tests**/Status.test.ts                      | src/templates/chatlevel/**tests**/PrestigeStatus.test.ts                           |
| src/templates/application/**tests**/Weather.test.ts                              | src/templates/chatlevel/**tests**/Weather.test.ts                                  |
| **tests**/templates/application/XpHistory/Bubble.test.ts                         | src/templates/chatlevel/**tests**/XpHistoryBubble.test.ts                          |
| src/templates/application/**tests**/Janken.rankCard.test.ts                      | src/templates/janken/**tests**/Janken.rankCard.test.ts                             |
| src/templates/application/**tests**/TopicCloud.test.ts                           | src/templates/topic/**tests**/TopicCloud.test.ts                                   |
| src/templates/application/Me/**tests**/Profile.test.ts                           | src/templates/user/me/**tests**/Profile.test.ts                                    |
| src/templates/application/Me/**tests**/subscription.test.ts                      | src/templates/user/me/**tests**/Subscription.test.ts                               |
| src/templates/application/**tests**/WorldBoss.test.ts                            | src/templates/worldboss/**tests**/WorldBoss.test.ts                                |
| **tests**/util/broadcastQueue.drain.test.ts                                      | src/util/**tests**/broadcastQueue.drain.test.ts                                    |
| **tests**/util/broadcastQueue.integration.test.ts                                | src/util/**tests**/broadcastQueue.integration.test.ts                              |
| **tests**/util/broadcastQueue.test.ts                                            | src/util/**tests**/broadcastQueue.test.ts                                          |
| **tests**/util/decimalInteger.test.ts                                            | src/util/**tests**/decimalInteger.test.ts                                          |
| **tests**/util/discord.test.ts                                                   | src/util/**tests**/discord.test.ts                                                 |
| **tests**/util/mysqlBigIntConfig.test.ts                                         | src/util/**tests**/mysql.bigIntConfig.test.ts                                      |
| **tests**/util/runtimeMysqlUtc.test.ts                                           | src/util/**tests**/mysql.runtimeUtc.test.ts                                        |
| **tests**/util/redisKeys.test.ts                                                 | src/util/**tests**/redisKeys.test.ts                                               |
| **tests**/util/replyTokenQueue.test.ts                                           | src/util/**tests**/replyTokenQueue.test.ts                                         |
| **tests**/util/runtimeMysqlUtcProbe.ts                                           | src/util/**tests**/runtimeMysqlUtcProbe.ts                                         |
