import { redis } from "../../src/util/redis";
import * as broadcastQueueModule from "../../src/util/broadcastQueue";
import { DefaultLogger } from "../../src/util/Logger";
import { main } from "../../bin/BroadcastQueueDrainer";

jest.mock("../../src/util/broadcastQueue", () => ({
  drain: jest.fn().mockResolvedValue({ drained: 0 }),
}));
jest.mock("../../src/util/replyTokenQueue", () => ({
  saveToken: jest.fn(),
  pullFreshToken: jest.fn(),
}));

const broadcastQueue = jest.mocked(broadcastQueueModule);

/** The client yields the keys of one SCAN page at a time. */
async function* scanPages(pages: readonly string[][]): ReturnType<typeof redis.scanIterator> {
  for (const page of pages) yield await Promise.resolve(page);
}

describe("BroadcastQueueDrainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("drains every matching BROADCAST_QUEUE_* key", async () => {
    jest
      .mocked(redis.scanIterator)
      .mockReturnValueOnce(scanPages([["BROADCAST_QUEUE_Ggrp1", "BROADCAST_QUEUE_Rrm1"]]));

    await main();

    expect(broadcastQueue.drain).toHaveBeenCalledTimes(2);
    expect(broadcastQueue.drain).toHaveBeenCalledWith("Ggrp1", expect.any(Object));
    expect(broadcastQueue.drain).toHaveBeenCalledWith("Rrm1", expect.any(Object));
  });

  it("drains every key of every page", async () => {
    jest
      .mocked(redis.scanIterator)
      .mockReturnValueOnce(
        scanPages([["BROADCAST_QUEUE_Ggrp1", "BROADCAST_QUEUE_Ggrp2"], ["BROADCAST_QUEUE_Rrm1"]])
      );

    await main();

    expect(broadcastQueue.drain.mock.calls.map(([sourceId]) => sourceId)).toEqual([
      "Ggrp1",
      "Ggrp2",
      "Rrm1",
    ]);
  });

  it("continues iteration when a single drain rejects", async () => {
    jest
      .mocked(redis.scanIterator)
      .mockReturnValueOnce(scanPages([["BROADCAST_QUEUE_Gbad", "BROADCAST_QUEUE_Ggood"]]));
    broadcastQueue.drain
      .mockRejectedValueOnce(new Error("db blip"))
      .mockResolvedValueOnce({ drained: 1 });

    await expect(main()).resolves.toBeUndefined();
    expect(broadcastQueue.drain).toHaveBeenCalledTimes(2);
  });

  it("passes MATCH/COUNT to scanIterator", async () => {
    jest.mocked(redis.scanIterator).mockReturnValueOnce(scanPages([]));
    await main();
    expect(redis.scanIterator).toHaveBeenCalledWith(
      expect.objectContaining({ MATCH: "BROADCAST_QUEUE_*" })
    );
  });

  it("swallows scanIterator failure so cron doesn't crash", async () => {
    const errSpy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    jest.mocked(redis.scanIterator).mockImplementationOnce(() => {
      throw new Error("redis down");
    });
    await expect(main()).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("no-ops cleanly when no keys match", async () => {
    jest.mocked(redis.scanIterator).mockReturnValueOnce(scanPages([]));
    await expect(main()).resolves.toBeUndefined();
    expect(broadcastQueue.drain).not.toHaveBeenCalled();
  });
});
