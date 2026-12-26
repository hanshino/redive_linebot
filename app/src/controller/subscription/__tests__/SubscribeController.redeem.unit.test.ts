// 兌換交易的「決策邏輯」單元測試：鎖序、重試分類、handleUser 延長/建立分支。
// model 層全部 mock，測的是 SubscribeController 與 SubscribeCardExchangeService 內的決策，不是真實交易/併發。
//
// 規格 §11 要求的真實 DB 整合測試
// `SubscribeController.redeem.test.js`（真實隔離測試 DB、真正交易重疊，涵蓋
// 雙玩家搶序號/雙序號並發/過期清理後重兌等情境）已於另一輪建立並通過，
// 此檔不重複那份證據，只覆蓋不需要真實 DB 也能驗證的決策分支，兩者並存、
// 用途不同、互不取代。
//
import { partial, stub } from "../../../../__tests__/helpers/partial";
import type * as Bot from "../../../lib/bot";
import * as SubscribeCardModule from "../../../model/subscription/SubscribeCard";
import type { SubscribeCardRow } from "../../../model/subscription/SubscribeCard";
import * as SubscribeCardCouponModule from "../../../model/subscription/SubscribeCardCoupon";
import type { SubscribeCardCouponRow } from "../../../model/subscription/SubscribeCardCoupon";
import * as SubscribeUserModule from "../../../model/subscription/SubscribeUser";
import type { SubscribeUserRow } from "../../../model/subscription/SubscribeUser";
import * as UserAutoPreferenceModule from "../../../model/user/UserAutoPreference";
import type { UserAutoPreferenceRow } from "../../../model/user/UserAutoPreference";
import * as GachaServiceModule from "../../../service/gacha/GachaService";
import { DefaultLogger } from "../../../util/logger";
import { mysql } from "../../../util/mysql";
import type * as SubscribeControllerModule from "../SubscribeController";

jest.mock("../../../model/subscription/SubscribeCard", () => ({
  findByKey: jest.fn(),
  SUPERSEDED_BY: {},
}));
jest.mock("../../../model/subscription/SubscribeCardCoupon", () => ({
  status: { unused: 0, used: 1 },
  lockBySerialNumber: jest.fn(),
  markUsed: jest.fn(),
}));
jest.mock("../../../model/subscription/SubscribeUser", () => {
  const model = jest.requireActual<typeof SubscribeUserModule>(
    "../../../model/subscription/SubscribeUser"
  );
  return { ...model, lockAllByUser: jest.fn(), create: jest.fn(), update: jest.fn() };
});
jest.mock("../../../model/user/UserAutoPreference", () => ({
  lockByUserId: jest.fn().mockResolvedValue(undefined),
  updateByUserId: jest.fn(),
  create: jest.fn(),
}));
jest.mock("../../../model/inventory/Inventory", () => ({}));
jest.mock("../../../service/gacha/GachaService", () => ({ clearDailyQuotaCache: jest.fn() }));
jest.mock("../../../service/quest/DailyRationService", () => ({ grantDailyRations: jest.fn() }));
jest.mock("../../../service/achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));
jest.mock("../../common/unlockNotice", () => ({
  notifyUnlocks: jest.fn().mockResolvedValue(undefined),
}));

const SubscribeCard = jest.mocked(SubscribeCardModule);
const SubscribeCardCoupon = jest.mocked(SubscribeCardCouponModule);
const SubscribeUser = jest.mocked(SubscribeUserModule);
const Preference = jest.mocked(UserAutoPreferenceModule);
const GachaService = jest.mocked(GachaServiceModule);
const raw = jest.mocked(mysql.raw);

// 使用 facade 的真 router symbols 取得 action，保留全域 fake getClient/chain；
// controller 載入時就會用到 router symbols，所以在換好之後才載入。
const mockBot = jest.requireMock<typeof Bot>("../../../lib/bot");
const { router, route, text, line } = jest.requireActual<typeof Bot>("../../../lib/bot");
Object.assign(mockBot, { router, route, text, line });
const SubscribeController =
  jest.requireActual<typeof SubscribeControllerModule>("../SubscribeController");

/** The player's row for the redeemed card, which lockAllByUser below answers with. */
const lockByUserAndCard = jest.fn<
  Promise<Partial<SubscribeUserRow> | undefined>,
  [userId: string, cardKey: string, trx: unknown]
>();

const card = (fields: Partial<SubscribeCardRow>): SubscribeCardRow =>
  partial<SubscribeCardRow>(fields);
const coupon = (fields: Partial<SubscribeCardCouponRow>): SubscribeCardCouponRow =>
  partial<SubscribeCardCouponRow>(fields);
const subscription = (fields: Partial<SubscribeUserRow>): SubscribeUserRow =>
  partial<SubscribeUserRow>(fields);

interface FakeContext {
  event: { source: { userId: string } };
  replyText: jest.Mock;
  sendText: jest.Mock;
}

function ctx(userId = "U" + "1".repeat(32)): FakeContext {
  return {
    event: { source: { userId } },
    replyText: jest.fn().mockResolvedValue(undefined),
    sendText: jest.fn().mockResolvedValue(undefined),
  };
}

function props(serialNumber = "s".repeat(36)) {
  return { match: { groups: { serial_number: serialNumber } } };
}

function callExchange(context: FakeContext, serialNumber: string): Promise<void> {
  const handler = SubscribeController.router.find(
    r => typeof r.predicate === "function" && r.action.name === "subscribeCouponExchange"
  );
  if (!handler) throw new Error("no subscribeCouponExchange route");
  return handler.action(stub(context), stub(props(serialNumber))) as Promise<void>;
}

/** When `mock` was first called, among all calls of all mocks. */
function firstCallOrder(mock: { mock: { invocationCallOrder: number[] } }): number {
  const [order] = mock.mock.invocationCallOrder;
  if (order === undefined) throw new Error("the mock was never called");
  return order;
}

beforeEach(() => {
  jest.clearAllMocks();
  raw.mockResolvedValue([[{ id: 1 }]]);
  jest
    .mocked(mysql.transaction)
    .mockImplementation(stub((work: (trx: unknown) => unknown) => work(mysql)));
  SubscribeCard.findByKey.mockResolvedValue(
    card({ key: "month", name: "月卡", duration: 30, effects: [] })
  );
  GachaService.clearDailyQuotaCache.mockResolvedValue(undefined);
  SubscribeUser.lockAllByUser.mockImplementation(async (userId, trx) => {
    const row = await lockByUserAndCard(userId, "month", trx);
    return row ? [subscription({ subscribe_card_key: "month", ...row })] : [];
  });
  SubscribeUser.create.mockResolvedValue(undefined);
  SubscribeUser.update.mockResolvedValue(undefined);
});

describe("Plus eligibility does not change ordinary renewal", () => {
  const now = new Date("2026-09-16T12:00:00Z");
  const day = 86400000;
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    Preference.lockByUserId.mockResolvedValue(
      partial<UserAutoPreferenceRow>({ auto_match_generation: 4, auto_match_bet_generation: 7 })
    );
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(coupon({ id: 1, status: 0 }));
  });
  afterEach(() => jest.useRealTimers());

  test.each(["month", "season"])(
    "%s renews existing row without INSERT or consent reset",
    async key => {
      SubscribeCard.findByKey.mockResolvedValue(card({ key, duration: 30, effects: [] }));
      SubscribeUser.lockAllByUser.mockResolvedValue([
        subscription({
          id: 9,
          subscribe_card_key: key,
          start_at: new Date(+now - day),
          end_at: new Date(+now + day),
        }),
      ]);
      await callExchange(ctx(), "serial");
      expect(SubscribeUser.create).not.toHaveBeenCalled();
      expect(SubscribeUser.update).toHaveBeenCalledWith(
        9,
        expect.objectContaining({
          end_at: new Date(+now + 31 * day),
        }),
        mysql
      );
      expect(Preference.updateByUserId).not.toHaveBeenCalled();
      expect(Preference.create).not.toHaveBeenCalled();
    }
  );

  test.each(["month", "season"])(
    "expired Plus requires reconsent despite active %s",
    async baseKey => {
      SubscribeCard.findByKey.mockResolvedValue(
        card({ key: "month_plus", duration: 30, effects: [] })
      );
      SubscribeUser.lockAllByUser.mockResolvedValue([
        subscription({
          id: 8,
          subscribe_card_key: baseKey,
          start_at: new Date(+now - day),
          end_at: new Date(+now + day),
        }),
        subscription({
          id: 9,
          subscribe_card_key: "month_plus",
          start_at: new Date(+now - day),
          end_at: now,
        }),
      ]);
      await callExchange(ctx(), "serial");
      expect(SubscribeUser.create).not.toHaveBeenCalled();
      expect(Preference.updateByUserId).toHaveBeenCalledWith(
        ctx().event.source.userId,
        {
          auto_match_enabled: 0,
          auto_match_generation: 5,
          auto_match_bet_enabled: 0,
          auto_match_bet_generation: 8,
        },
        mysql
      );
      const locksUserAt = firstCallOrder(raw);
      const locksSubscriptionsAt = firstCallOrder(SubscribeUser.lockAllByUser);
      expect(locksUserAt).toBeLessThan(locksSubscriptionsAt);
      expect(locksSubscriptionsAt).toBeLessThan(firstCallOrder(Preference.lockByUserId));
    }
  );

  test("continuous Plus renewal preserves consent", async () => {
    SubscribeCard.findByKey.mockResolvedValue(
      card({ key: "month_plus", duration: 30, effects: [] })
    );
    SubscribeUser.lockAllByUser.mockResolvedValue([
      subscription({
        id: 9,
        subscribe_card_key: "month_plus",
        start_at: now,
        end_at: new Date(+now + day),
      }),
    ]);
    await callExchange(ctx(), "serial");
    expect(SubscribeUser.update).toHaveBeenCalledTimes(1);
    expect(Preference.updateByUserId).not.toHaveBeenCalled();
    expect(Preference.create).not.toHaveBeenCalled();
  });
});

describe("subscribeCouponExchange：查無序號 / 已使用 / 查無卡片", () => {
  it("序號查無資料：不進交易，回覆查無此序號", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(c.sendText).toHaveBeenCalledWith(
      expect.stringContaining("message.subscribe.serial_number_not_found")
    );
    expect(SubscribeUser.create).not.toHaveBeenCalled();
  });

  it("序號已使用：不進行任何寫入，回覆已使用", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(coupon({ id: 1, status: 1 }));
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.subscribe.serial_number_used")
    );
    expect(SubscribeUser.create).not.toHaveBeenCalled();
  });

  it("卡片資料查無：回覆聯絡管理員，不寫入", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "ghost" })
    );
    SubscribeCard.findByKey.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
    expect(SubscribeUser.create).not.toHaveBeenCalled();
  });
});

describe("subscribeCouponExchange：首次建立 vs 延長", () => {
  it("查無既有 subscribe_user：走建立路徑（isContinue=false）", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeUser.create).toHaveBeenCalledTimes(1);
    expect(SubscribeUser.update).not.toHaveBeenCalled();
    expect(GachaService.clearDailyQuotaCache).toHaveBeenCalledWith(c.event.source.userId);
  });

  it("已有未過期的 subscribe_user：走延長路徑（isContinue=true），呼叫 update 不呼叫 create", async () => {
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue({ id: 9, end_at: future });
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeUser.update).toHaveBeenCalledTimes(1);
    expect(SubscribeUser.create).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.subscribe.coupon_exchange_success_continue")
    );
  });

  it("已有但已過期的 subscribe_user：走重新開始路徑（isContinue=false），仍是 update 不是 create", async () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue({ id: 9, end_at: past });
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeUser.update).toHaveBeenCalledTimes(1);
    expect(c.replyText).not.toHaveBeenCalledWith(
      expect.stringContaining("coupon_exchange_success_continue")
    );
  });
});

describe("subscribeCouponExchange：重試分類與次數上限", () => {
  it("ER_LOCK_DEADLOCK 會重試，最終成功則總嘗試不超過 3 次", async () => {
    let call = 0;
    SubscribeCardCoupon.lockBySerialNumber.mockImplementation(() => {
      call += 1;
      return call < 3
        ? Promise.reject(Object.assign(new Error("deadlock"), { code: "ER_LOCK_DEADLOCK" }))
        : Promise.resolve(coupon({ id: 1, status: 0, subscribe_card_key: "month" }));
    });
    lockByUserAndCard.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(call).toBe(3);
    expect(SubscribeUser.create).toHaveBeenCalledTimes(1);
  });

  it("超過重試上限（連續 3 次 deadlock）最終回報聯絡管理員，不假裝成功", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockRejectedValue(
      Object.assign(new Error("deadlock"), { code: "ER_LOCK_DEADLOCK" })
    );
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeCardCoupon.lockBySerialNumber).toHaveBeenCalledTimes(3);
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
  });

  it("ER_DUP_ENTRY 但不是 subscribe_user 複合唯一鍵 —— 不重試，直接回報失敗", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue(undefined);
    SubscribeUser.create.mockRejectedValue(
      Object.assign(new Error("dup"), {
        code: "ER_DUP_ENTRY",
        sqlMessage: "Duplicate entry for key 'some_other_unique'",
      })
    );
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeCardCoupon.lockBySerialNumber).toHaveBeenCalledTimes(1);
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
  });

  it("subscribe_user 複合唯一鍵 ER_DUP_ENTRY 會重試（首次建立時的 INSERT 競態）", async () => {
    let createCalls = 0;
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValueOnce(undefined).mockResolvedValueOnce({
      id: 9,
      end_at: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    });
    SubscribeUser.create.mockImplementation(() => {
      createCalls += 1;
      return Promise.reject(
        Object.assign(new Error("dup"), {
          code: "ER_DUP_ENTRY",
          sqlMessage:
            "Duplicate entry for key 'subscribe_user.subscribe_user_user_id_subscribe_card_key_unique'",
        })
      );
    });
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    // 第一次 lockByUserAndCard 沒讀到既有列 -> 走 create -> 撞唯一鍵 -> 重試；
    // 第二次重讀到既有列 -> 改走 update。
    expect(createCalls).toBe(1);
    expect(SubscribeUser.update).toHaveBeenCalledTimes(1);
  });

  it("非分類內錯誤（例如一般連線錯誤）一律不重試，直接失敗", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockRejectedValue(new Error("ECONNRESET"));
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(SubscribeCardCoupon.lockBySerialNumber).toHaveBeenCalledTimes(1);
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
  });

  it("sentinel：Knex 例外 message/sqlMessage 帶假金額/序號時，log 絕不能印出該原始字串", async () => {
    const spy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    const SENTINEL_AMOUNT = "8888888.88";
    const SENTINEL_SERIAL = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const sqlLikeError = Object.assign(
      new Error(
        `update subscribe_card_coupon set used_by='${SENTINEL_SERIAL}' where amount=${SENTINEL_AMOUNT}`
      ),
      {
        code: "ER_LOCK_DEADLOCK",
        sqlMessage: `Deadlock found on serial='${SENTINEL_SERIAL}' amount=${SENTINEL_AMOUNT}`,
      }
    );
    // 連續 3 次都丟這個帶敏感值的錯誤，逼進最終的「未分類/重試上限」log 路徑。
    SubscribeCardCoupon.lockBySerialNumber.mockRejectedValue(sqlLikeError);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    const loggedText = spy.mock.calls.map(args => args.join(" ")).join("\n");
    expect(loggedText).not.toContain(SENTINEL_AMOUNT);
    expect(loggedText).not.toContain(SENTINEL_SERIAL);
    spy.mockRestore();
  });
});

describe("subscribeCouponExchange：副作用在交易之外", () => {
  it("成功後才呼叫 clearDailyQuotaCache / AchievementEngineService.evaluate", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(GachaService.clearDailyQuotaCache).toHaveBeenCalledTimes(1);
  });

  it("失敗時不呼叫任何成功副作用", async () => {
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(undefined);
    const c = ctx();

    await callExchange(c, "s".repeat(36));

    expect(GachaService.clearDailyQuotaCache).not.toHaveBeenCalled();
  });

  it("commit 後的副作用（clearDailyQuotaCache）失敗，不會觸發重新開一個兌換交易", async () => {
    // 見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §7：兌換交易本身的
    // 重試（deadlock/唯一鍵競態）只包在 SubscribeCardExchangeService.redeem 內；一旦交易 commit
    // 成功，後續的快取清除等副作用即使失敗，也絕不能倒回去重跑整筆兌換交易
    // （否則同一張序號可能被判定「已使用」而重複觸發 SubscribeUser 的建立/更新）。
    SubscribeCardCoupon.lockBySerialNumber.mockResolvedValue(
      coupon({ id: 1, status: 0, subscribe_card_key: "month" })
    );
    lockByUserAndCard.mockResolvedValue(undefined);
    GachaService.clearDailyQuotaCache.mockRejectedValue(new Error("cache down"));
    const c = ctx();

    await expect(callExchange(c, "s".repeat(36))).rejects.toThrow("cache down");

    expect(SubscribeCardCoupon.lockBySerialNumber).toHaveBeenCalledTimes(1);
    expect(SubscribeUser.create).toHaveBeenCalledTimes(1);
  });
});
