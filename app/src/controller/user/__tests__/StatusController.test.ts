import type * as Bot from "../../../lib/bot";
import * as StoneLedgerServiceModule from "../../../service/stone/StoneLedgerService";
import { stub } from "../../../../__tests__/helpers/partial";
import type * as StatusController from "../StatusController";

const { router, route, run, text } = jest.requireActual<typeof Bot>("../../../lib/bot");
Object.assign(jest.requireMock<typeof Bot>("../../../lib/bot"), { router, route, run, text });
jest.mock("../../../util/umami", () => ({ trackBot: jest.fn() }));
jest.mock("../../../service/stone/StoneLedgerService", () => ({ getBalance: jest.fn() }));

const commands = jest.requireActual<typeof StatusController>("../StatusController");
const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);

async function send(message: string) {
  const context = {
    event: { isText: true, text: message, message: { text: message }, source: { userId: "U1" } },
    replyText: jest.fn(),
    replyFlex: jest.fn(),
  };
  let action: unknown = await router(commands.router)(stub(context), stub({ next: jest.fn() }));
  while (typeof action === "function") action = await action(context, {});
  return context;
}

test.each(["#我的女神石", "#帳本", "#女神石帳本", "/my_money"])(
  "%s answers with the 餘額 and a button to the 帳本",
  async message => {
    StoneLedgerService.getBalance.mockResolvedValue(1234567);

    const { replyFlex } = await send(message);

    expect(replyFlex).toHaveBeenCalledTimes(1);
    const [altText, bubble] = replyFlex.mock.calls[0];
    expect(altText).toBe("你有 1,234,567 女神石");
    expect(JSON.stringify(bubble)).toContain("1,234,567");
    expect(JSON.stringify(bubble)).toMatch(/liff\.line\.me\/[^"]*\/stones"/);
  }
);

test("#贊助帳本 is not this command", async () => {
  expect((await send("#贊助帳本")).replyFlex).not.toHaveBeenCalled();
});
