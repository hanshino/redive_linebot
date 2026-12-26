// How the 帳本 sorts a period's 分錄 into income sources. Pure: no database.
import * as StoneLedgerService from "../StoneLedgerService";

describe("StoneLedgerService.groupIncome", () => {
  it("groups 種類 into fixed sources, nets betting, skips other refunds, sorts by amount", () => {
    const out = StoneLedgerService.groupIncome([
      { kind: "daily_quest", amount: 150 },
      { kind: "daily_quest_weekly", amount: 500 },
      { kind: "janken_bet_escrow", amount: -200 },
      { kind: "janken_bet_win", amount: 180 },
      { kind: "janken_bounty_claim", amount: 20 },
      { kind: "janken_bet_refund", amount: 100 },
      { kind: "race_bet", amount: -50 },
      { kind: "race_payout", amount: "60" },
      { kind: "race_refund", amount: 50 },
      { kind: "worldboss_season_reward", amount: 30 },
      { kind: "public_market_sell", amount: 90 },
      { kind: "public_market_buy_order_reserve", amount: -500 },
      { kind: "public_market_buy_order_refund_cancel", amount: 300 },
      { kind: "achievement_reward", amount: 10 },
      { kind: "gacha_repeat_reward", amount: 40 },
      { kind: "alchemy_mist", amount: 5 },
      { kind: "daily_ration", amount: 25 },
      { kind: "atm_transfer", amount: 7 },
      { kind: "legacy", amount: 3 },
    ]);

    expect(out.bySource).toEqual([
      { source: "quest", label: "每日任務", amount: 650 },
      { source: "janken", label: "猜拳", amount: 100 },
      { source: "market", label: "交易", amount: 90 },
      { source: "race", label: "賽馬", amount: 60 },
      { source: "gacha", label: "轉蛋", amount: 40 },
      { source: "worldboss", label: "世界王", amount: 30 },
      { source: "subscription", label: "訂閱", amount: 25 },
      { source: "achievement", label: "成就", amount: 10 },
      { source: "other", label: "其他", amount: 10 },
      { source: "weather", label: "天氣", amount: 5 },
    ]);
    expect(out.total).toBe(1020);
  });

  it("drops a betting source that lost money today", () => {
    const out = StoneLedgerService.groupIncome([
      { kind: "race_bet", amount: -300 },
      { kind: "race_payout", amount: 120 },
      { kind: "daily_quest", amount: 150 },
    ]);
    expect(out).toEqual({
      total: 150,
      bySource: [{ source: "quest", label: "每日任務", amount: 150 }],
    });
  });

  it("returns an empty breakdown for no rows", () => {
    expect(StoneLedgerService.groupIncome([])).toEqual({ total: 0, bySource: [] });
  });
});
