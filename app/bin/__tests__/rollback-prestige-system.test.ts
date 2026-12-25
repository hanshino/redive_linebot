import * as fs from "fs";
import { mysql } from "../../src/util/mysql";
import { redis } from "../../src/util/redis";
import { main } from "../rollback-prestige-system";
import {
  LEGACY_TIERS,
  SENTINEL_NOTE,
} from "../../migrations/20260501150000_grant_legacy_tier_achievements";
import { stub } from "../../__tests__/helpers/partial";

jest.mock("fs", () => {
  // Partial mock — preserve real fs for unrelated callers (knex bootstrap
  // touches fs before this test runs, full replacement breaks loading).
  const actual = jest.requireActual<typeof fs>("fs");
  return {
    ...actual,
    mkdirSync: jest.fn(),
    writeFileSync: jest.fn(),
  };
});

const DROP_NEW = "drop table `chat_user_data`";
const RENAME_LEGACY = "rename table `chat_user_data_legacy_snapshot` to `chat_user_data`";

/** Answers the rollback's queries; `statements` collects the ones that change something. */
function primeDatabase({
  hasLegacy = true,
  hasNew = true,
  tiers = LEGACY_TIERS,
}: { hasLegacy?: boolean; hasNew?: boolean; tiers?: readonly { key: string }[] } = {}) {
  const statements: [string, readonly unknown[]][] = [];
  const present: Record<string, boolean> = {
    chat_user_data_legacy_snapshot: hasLegacy,
    chat_user_data: hasNew,
  };
  const answer = (sql: string, params: readonly unknown[]): unknown[] => {
    if (sql.includes("information_schema.tables"))
      return [present[String(params[0])] === true ? [{}] : []];
    if (sql.startsWith("select `id`, `key` from `achievements`")) {
      return [tiers.map((t, i) => ({ id: i + 1, key: t.key }))];
    }
    statements.push([sql, params]);
    if (sql === DROP_NEW || sql === RENAME_LEGACY) return [{ affectedRows: 0 }];
    if (sql.startsWith("delete from `user_achievements`")) return [{ affectedRows: 2572 }];
    if (sql.startsWith("delete from `inventory`")) return [{ affectedRows: 2571 }];
    throw new Error(`unexpected ${sql}`);
  };
  jest
    .mocked(mysql.raw)
    .mockImplementation(
      stub((sql: string, params: readonly unknown[]) =>
        Promise.resolve().then(() => answer(sql, params))
      )
    );
  return statements;
}

describe("rollback-prestige-system", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(redis.get).mockReset();
    jest.mocked(mysql.raw).mockReset();
    primeDatabase();
  });

  describe("pause guard", () => {
    it("aborts when chat:exp-paused is unset", async () => {
      jest.mocked(redis.get).mockResolvedValueOnce(null);
      await expect(main()).rejects.toThrow(/chat:exp-paused is not set/);
    });

    it("aborts when chat:exp-paused is '0'", async () => {
      jest.mocked(redis.get).mockResolvedValueOnce("0");
      await expect(main()).rejects.toThrow(/chat:exp-paused is not set/);
    });
  });

  describe("schema guard", () => {
    beforeEach(() => {
      jest.mocked(redis.get).mockResolvedValue("1");
    });

    it("aborts when legacy snapshot was already dropped (T+72h passed)", async () => {
      const statements = primeDatabase({ hasLegacy: false });
      await expect(main()).rejects.toThrow(/rollback window has likely closed/);
      expect(statements).toEqual([]);
    });

    it("aborts when chat_user_data is missing (partially rolled back)", async () => {
      const statements = primeDatabase({ hasLegacy: true, hasNew: false });
      await expect(main()).rejects.toThrow(/already partially rolled back/);
      expect(statements).toEqual([]);
    });
  });

  describe("happy path", () => {
    beforeEach(() => {
      jest.mocked(redis.get).mockResolvedValue("1");
    });

    it("drops the new table, renames legacy back, and revokes 3-tier unlocks + sentinel inventory", async () => {
      const statements = primeDatabase();

      const audit = await main();

      // Exactly these, in this order: the drop has to come before the rename.
      expect(statements).toEqual([
        [DROP_NEW, []],
        [RENAME_LEGACY, []],
        ["delete from `user_achievements` where `achievement_id` in (?, ?, ?)", [1, 2, 3]],
        ["delete from `inventory` where `note` = ?", [SENTINEL_NOTE]],
      ]);
      expect(audit.tier_achievement_ids).toEqual([1, 2, 3]);
      expect(audit.revoked_count).toBe(2572);
      expect(audit.inventory_revoked_count).toBe(2571);
      expect(audit.schema_swapped).toBe(true);
      expect(fs.writeFileSync).toHaveBeenCalledTimes(1);
    });

    it("aborts cleanly when any tier achievement is missing from cache", async () => {
      // Only return 2 of the 3 expected tier rows
      const statements = primeDatabase({
        tiers: [{ key: "prestige_pioneer" }, { key: "legacy_lv80" }],
      });

      await expect(main()).rejects.toThrow(/missing.*legacy_lv50/);
      expect(statements).toEqual([]);
    });
  });

  describe("module exports", () => {
    it("inherits sentinel note constant from migration so audit + filter stay aligned", () => {
      expect(SENTINEL_NOTE).toMatch(/legacy-tier-migration/);
    });
  });
});
