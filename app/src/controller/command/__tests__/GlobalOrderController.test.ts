import type { Request, Response } from "express";
import { partial, stub } from "../../../../__tests__/helpers/partial";
import * as handler from "../../../handler/command/GlobalOrderHandler";
import * as GlobalOrderService from "../../../service/command/GlobalOrderService";

jest.mock("../../../service/command/GlobalOrderService", () => ({
  insertData: jest.fn(),
  updateData: jest.fn(),
  deleteData: jest.fn(),
  fetchAllData: jest.fn(),
}));

const OrderService = jest.mocked(GlobalOrderService);

function mockReqRes(body: Record<string, unknown> = {}) {
  let status = 200;
  let payload: unknown;
  const res = {
    status(c: number) {
      status = c;
      return this;
    },
    json(o: unknown) {
      payload = o;
    },
  };
  const next = jest.fn();
  return {
    req: partial<Request>({ body, params: {} }),
    res: stub(res) as Response,
    next,
    get: () => ({ status, payload }),
  };
}

describe("GlobalOrders handler insertGlobalOrders", () => {
  beforeEach(() => jest.clearAllMocks());

  it("coerces empty senderName/senderIcon to null instead of leaving them undefined", async () => {
    const { req, res, next } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      senderName: "",
      senderIcon: "",
      replyDatas: [{ messageType: "text", reply: "yo" }],
    });

    await handler.insertGlobalOrders(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const passed = OrderService.insertData.mock.calls[0]?.[0];
    expect(passed?.senderName).toBeNull();
    expect(passed?.senderIcon).toBeNull();
    expect(passed?.replyDatas[0]?.messageType).toBe("text");
  });

  it("defaults missing replyData.messageType to 'text'", async () => {
    const { req, res, next } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      senderName: "x",
      senderIcon: "y",
      replyDatas: [{ reply: "yo" }],
    });

    await handler.insertGlobalOrders(req, res, next);

    const passed = OrderService.insertData.mock.calls[0]?.[0];
    expect(passed?.replyDatas[0]?.messageType).toBe("text");
    expect(passed?.replyDatas[0]?.reply).toBe("yo");
  });

  it("rejects empty replyDatas with 400 (not 5xx)", async () => {
    const { req, res, next, get } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      replyDatas: [],
    });

    await handler.insertGlobalOrders(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(get().status).toBe(400);
    expect(OrderService.insertData).not.toHaveBeenCalled();
  });

  it("forwards model errors via next() instead of rethrowing into async void", async () => {
    OrderService.insertData.mockRejectedValueOnce(new Error("boom"));
    const { req, res, next } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      replyDatas: [{ messageType: "text", reply: "yo" }],
    });

    await handler.insertGlobalOrders(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it("caps replyDatas at 5 entries", async () => {
    const { req, res, next } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      replyDatas: Array.from({ length: 8 }, (_, i) => ({
        messageType: "text",
        reply: `r${String(i)}`,
      })),
    });

    await handler.insertGlobalOrders(req, res, next);

    const passed = OrderService.insertData.mock.calls[0]?.[0];
    expect(passed?.replyDatas).toHaveLength(5);
  });
});

describe("GlobalOrders handler updateGlobalOrders", () => {
  beforeEach(() => jest.clearAllMocks());

  it("rejects missing orderKey with 400", async () => {
    const { req, res, next, get } = mockReqRes({
      orderKey: "",
      order: "hi",
      touchType: "1",
      replyDatas: [{ messageType: "text", reply: "yo" }],
    });

    await handler.updateGlobalOrders(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(get().status).toBe(400);
    expect(OrderService.updateData).not.toHaveBeenCalled();
  });

  it("normalizes payload before calling model", async () => {
    const { req, res, next } = mockReqRes({
      orderKey: "abc",
      order: "hi",
      touchType: "1",
      senderName: "",
      senderIcon: "",
      replyDatas: [{ reply: "yo" }],
    });

    await handler.updateGlobalOrders(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const passed = OrderService.updateData.mock.calls[0]?.[0];
    expect(passed?.orderKey).toBe("abc");
    expect(passed?.senderName).toBeNull();
    expect(passed?.senderIcon).toBeNull();
    expect(passed?.replyDatas[0]?.messageType).toBe("text");
  });
});
