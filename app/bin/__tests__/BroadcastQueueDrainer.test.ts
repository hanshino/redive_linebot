// Keep client resolution outside the recurring drain tick.
import type * as Bot from "../../src/lib/bot";
import type * as RedisModule from "../../src/util/redis";
import type * as BroadcastQueueDrainer from "../BroadcastQueueDrainer";

describe("bin/BroadcastQueueDrainer ioredis leak guard", () => {
  let mockBot: typeof Bot;
  let main: typeof BroadcastQueueDrainer.main;

  beforeAll(() => {
    jest.resetModules();
    mockBot = jest.requireMock<typeof Bot>("../../src/lib/bot");
    const { redis: mockRedis } = jest.requireMock<typeof RedisModule>("../../src/util/redis");
    mockRedis.scanIterator = jest.fn(() =>
      (async function* () {
        // yields no key
      })()
    );
    main = jest.requireActual<typeof BroadcastQueueDrainer>("../BroadcastQueueDrainer").main;
  });

  it("requires getClient exactly once at module load", () => {
    expect(mockBot.getClient).toHaveBeenCalledTimes(1);
    expect(mockBot.getClient).toHaveBeenCalledWith("line");
  });

  it("never reinvokes getClient when main runs repeatedly", async () => {
    for (let i = 0; i < 10; i++) {
      await main();
    }
    expect(mockBot.getClient).toHaveBeenCalledTimes(1);
  });
});
