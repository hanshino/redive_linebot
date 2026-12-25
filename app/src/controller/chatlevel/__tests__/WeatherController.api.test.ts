import type { Request, Response } from "express";
import * as WeatherHandler from "../../../handler/chatlevel/WeatherHandler";
import * as WeatherServiceModule from "../../../service/chatlevel/ChatWeatherService";
import type {
  PurchaseErrorCode,
  PurchaseResult,
  WeatherStatus,
} from "../../../service/chatlevel/ChatWeatherService";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../service/chatlevel/ChatWeatherService", () => ({
  getTodayStatus: jest.fn(),
  purchaseTodayProtection: jest.fn(),
}));

const WeatherService = jest.mocked(WeatherServiceModule);

const makeRes = () =>
  partial<Response>({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });
const req = partial<Request>({ profile: { userId: "U" + "a".repeat(32) } });

beforeEach(() => jest.clearAllMocks());

describe("apiGetToday", () => {
  it("returns status with snake_case balance key", async () => {
    WeatherService.getTodayStatus.mockResolvedValue(
      partial<WeatherStatus>({
        date: "2026-07-09",
        weather: { weather_key: "noisy_wind" },
        protection: null,
        godStoneBalance: 860,
        purchaseEnabled: false,
      })
    );
    const res = makeRes();
    await WeatherHandler.apiGetToday(req, res);
    expect(res.json).toHaveBeenCalledWith({
      date: "2026-07-09",
      weather: { weather_key: "noisy_wind" },
      protection: null,
      god_stone_balance: 860,
      purchase_enabled: false,
    });
  });
});

describe("apiPurchase", () => {
  it("200 on success", async () => {
    WeatherService.purchaseTodayProtection.mockResolvedValue(
      partial<PurchaseResult>({ ok: true, protection: { id: 1 } })
    );
    const res = makeRes();
    await WeatherHandler.apiPurchase(req, res);
    expect(res.json).toHaveBeenCalledWith({ ok: true, protection: { id: 1 } });
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each<[PurchaseErrorCode]>([
    ["NO_PROTECTION"],
    ["ALREADY_PROTECTED"],
    ["INSUFFICIENT_STONE"],
    ["DISABLED"],
  ])("400 + code on %s", async code => {
    WeatherService.purchaseTodayProtection.mockResolvedValue({ ok: false, code });
    const res = makeRes();
    await WeatherHandler.apiPurchase(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code }));
  });
});
