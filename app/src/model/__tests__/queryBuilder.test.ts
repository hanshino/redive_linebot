// Regression guard for transaction scoping: a model function takes its transaction as an argument,
// so a query can never run inside the transaction of a concurrent request, nor a transactional
// write on the pool.
import type { Knex } from "knex";
import { queryBuilder } from "../queryBuilder";
import { mysql } from "../../util/mysql";

const ONE_ROW_WRITTEN = [{ insertId: 0, affectedRows: 1 }];

function fakeTransaction(): Knex {
  // raw is all the query builder calls on its executor.
  const trx: Pick<Knex, "raw"> = { raw: jest.fn().mockResolvedValue(ONE_ROW_WRITTEN) };
  return trx as Knex;
}

async function addItem(userId: string, trx?: Knex): Promise<void> {
  await queryBuilder(trx).insertInto("inventory").values({ userId, itemId: 1, star: 3 }).execute();
}

const INSERT = "insert into `inventory` (`userId`, `itemId`, `star`) values (?, ?, ?)";

describe("queryBuilder transaction scoping", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(mysql.raw).mockResolvedValue(ONE_ROW_WRITTEN);
  });

  it("runs on the pool when no transaction is passed", async () => {
    await addItem("U1");
    expect(mysql.raw).toHaveBeenCalledWith(INSERT, ["U1", 1, 3]);
  });

  it("runs on the passed transaction and never touches the pool", async () => {
    const trx = fakeTransaction();
    await addItem("U1", trx);

    expect(trx.raw).toHaveBeenCalledTimes(1);
    expect(trx.raw).toHaveBeenCalledWith(INSERT, ["U1", 1, 3]);
    expect(mysql.raw).not.toHaveBeenCalled();
  });

  it("keeps two interleaved transactions apart, and nothing of them afterwards", async () => {
    const trxA = fakeTransaction();
    const trxB = fakeTransaction();
    await Promise.all([addItem("UA", trxA), addItem("UB", trxB)]);

    expect(jest.mocked(trxA.raw).mock.calls).toEqual([[INSERT, ["UA", 1, 3]]]);
    expect(jest.mocked(trxB.raw).mock.calls).toEqual([[INSERT, ["UB", 1, 3]]]);
    expect(mysql.raw).not.toHaveBeenCalled();

    await addItem("U1");
    expect(mysql.raw).toHaveBeenCalledTimes(1);
  });

  it("binds operator, plain and Date conditions as scalars", async () => {
    const date = new Date("2026-01-01T00:00:00.000Z");
    await queryBuilder()
      .selectFrom("subscribe_user")
      .select("id")
      .where("subscribe_user.start_at", "<=", date)
      .where("user_id", "=", "U123")
      .execute();

    expect(mysql.raw).toHaveBeenCalledWith(
      "select `id` from `subscribe_user` where `subscribe_user`.`start_at` <= ? and `user_id` = ?",
      [date, "U123"]
    );
  });
});
