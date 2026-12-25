import { redis } from "../../src/util/redis";
import * as pipeline from "../../src/service/chatlevel/chatXp/pipeline";
import { main as ChatExpUpdate } from "../ChatExpUpdate";

describe("ChatExpUpdate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(pipeline, "processBatch").mockResolvedValue();
  });

  it("no-ops when queue is empty", async () => {
    jest.mocked(redis.rPop).mockResolvedValue(null);
    await ChatExpUpdate();
    expect(pipeline.processBatch).not.toHaveBeenCalled();
  });

  it("pops up to 1000 events and hands them to pipeline.processBatch", async () => {
    const events = Array.from({ length: 3 }, (_, i) => ({
      userId: `U${String(i)}`,
      groupId: "G",
      ts: 1700000000000 + i,
      timeSinceLastMsg: null,
      groupCount: 3,
    }));
    jest
      .mocked(redis.rPop)
      .mockResolvedValueOnce(JSON.stringify(events[0]))
      .mockResolvedValueOnce(JSON.stringify(events[1]))
      .mockResolvedValueOnce(JSON.stringify(events[2]))
      .mockResolvedValueOnce(null);

    await ChatExpUpdate();

    expect(pipeline.processBatch).toHaveBeenCalledTimes(1);
    expect(pipeline.processBatch).toHaveBeenCalledWith(events);
  });

  it("skips unparseable queue items but still processes parseable ones", async () => {
    const good = {
      userId: "Ua",
      groupId: "G",
      ts: 1700000000000,
      timeSinceLastMsg: null,
      groupCount: 3,
    };
    jest
      .mocked(redis.rPop)
      .mockResolvedValueOnce("{{ bad json")
      .mockResolvedValueOnce(JSON.stringify(good))
      .mockResolvedValueOnce(null);

    await ChatExpUpdate();

    expect(pipeline.processBatch).toHaveBeenCalledWith([good]);
  });

  it("re-enters are guarded (running=true short-circuits)", async () => {
    jest.mocked(redis.rPop).mockImplementation(
      () =>
        new Promise(resolve => {
          setTimeout(() => {
            resolve(null);
          }, 20);
        })
    );
    const p1 = ChatExpUpdate();
    const p2 = ChatExpUpdate();
    await Promise.all([p1, p2]);
    // One run reads the empty queue once. A second run that got past the guard would read again.
    expect(redis.rPop).toHaveBeenCalledTimes(1);
  });
});
