// How the 帳本 sorts a period's 分錄 into income sources. Pure: no database.
const StoneLedger = require("../StoneLedger");

describe("StoneLedger.groupIncome", () => {
  it("groups notes into fixed sources, nets betting, skips other refunds, sorts by amount", () => {
    const out = StoneLedger.groupIncome([
      { note: "daily_quest", amount: 150 },
      { note: "daily_quest_weekly", amount: 500 },
      { note: "janken_bet", amount: -200 },
      { note: "janken_bet_win", amount: 180 },
      { note: "janken_bounty_claim", amount: 20 },
      { note: "janken_bet_refund", amount: 100 },
      { note: "race_bet", amount: -50 },
      { note: "race_payout", amount: "60" },
      { note: "race_refund", amount: 50 },
      { note: "worldboss_season_3", amount: 30 },
      { note: "public_market:sell:9", amount: 90 },
      { note: "public_market:buy_order:9", amount: -500 },
      { note: "public_market:buy_order:refund:cancel:9", amount: 300 },
      { note: "成就獎勵", amount: 10 },
      { note: "重複角色女神石", amount: 40 },
      { note: "alchemy_mist", amount: 5 },
      { note: "month daily ration", amount: 25 },
      { note: "atm", amount: 7 },
      { note: null, amount: 3 },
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
    const out = StoneLedger.groupIncome([
      { note: "race_bet", amount: -300 },
      { note: "race_payout", amount: 120 },
      { note: "daily_quest", amount: 150 },
    ]);
    expect(out).toEqual({
      total: 150,
      bySource: [{ source: "quest", label: "每日任務", amount: 150 }],
    });
  });

  it("returns an empty breakdown for no rows", () => {
    expect(StoneLedger.groupIncome([])).toEqual({ total: 0, bySource: [] });
  });
});
