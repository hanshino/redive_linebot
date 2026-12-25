import { mysql } from "../../src/util/mysql";
import { DefaultLogger } from "../../src/util/Logger";
import { main } from "../../bin/ChatExpEventsPrune";

describe("ChatExpEventsPrune", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(mysql.raw).mockReset();
  });

  it("issues a single 30-day retention DELETE on chat_exp_events", async () => {
    jest.mocked(mysql.raw).mockResolvedValue([{ affectedRows: 42 }]);

    await main();

    expect(mysql.raw).toHaveBeenCalledTimes(1);
    expect(mysql.raw).toHaveBeenCalledWith(
      "delete from `chat_exp_events` where `ts` < NOW() - INTERVAL ? DAY",
      [30]
    );
    expect(DefaultLogger.info).toHaveBeenCalledWith(
      "[ChatExpEventsPrune] deleted 42 rows older than 30d"
    );
  });

  it("returns cleanly when there's nothing to prune", async () => {
    jest.mocked(mysql.raw).mockResolvedValue([{ affectedRows: 0 }]);
    await expect(main()).resolves.toBeUndefined();
    expect(mysql.raw).toHaveBeenCalledTimes(1);
    expect(DefaultLogger.error).not.toHaveBeenCalled();
  });

  it("swallows errors so cron doesn't crash the worker", async () => {
    jest.mocked(mysql.raw).mockImplementation(() => {
      throw new Error("db connection lost");
    });

    await expect(main()).resolves.toBeUndefined();
    expect(DefaultLogger.error).toHaveBeenCalled();
  });

  it("swallows errors the DELETE rejects with", async () => {
    jest.mocked(mysql.raw).mockRejectedValue(new Error("lock wait timeout"));

    await expect(main()).resolves.toBeUndefined();
    expect(DefaultLogger.error).toHaveBeenCalled();
  });
});
