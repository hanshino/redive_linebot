import { currentAliases, setAlias } from "../../src/service/AliasService";
import { redis } from "../../src/util/redis";

// The shared redis mock in setup.js has no `keys`.
const keys = jest.fn();
Object.assign(redis, { keys });

describe("AliasService.currentAliases", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.mocked(redis.get).mockResolvedValue("#抽");
    keys.mockResolvedValue(["alias:抽"]);
    // Forgets what the previous test listed.
    await setAlias("抽", "#抽");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("lists the keys once for messages that follow each other", async () => {
    await expect(currentAliases()).resolves.toEqual([{ alias: "抽", command: "#抽" }]);
    await currentAliases();

    expect(keys).toHaveBeenCalledTimes(1);
  });

  it("lists them again after a minute", async () => {
    const start = Date.now();
    const now = jest.spyOn(Date, "now").mockReturnValue(start);
    await currentAliases();

    now.mockReturnValue(start + 60_000);
    await currentAliases();

    expect(keys).toHaveBeenCalledTimes(2);
  });

  it("knows a new alias at once", async () => {
    await currentAliases();
    keys.mockResolvedValue(["alias:抽", "alias:爆"]);
    await setAlias("爆", "#消耗抽");

    await expect(currentAliases()).resolves.toHaveLength(2);
  });

  it("does not remember a failed listing", async () => {
    keys.mockRejectedValueOnce(new Error("down"));

    await expect(currentAliases()).rejects.toThrow("down");
    await expect(currentAliases()).resolves.toHaveLength(1);
  });
});
