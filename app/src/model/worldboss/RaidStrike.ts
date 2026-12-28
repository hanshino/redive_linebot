import { dateValue, queryBuilder, type Executor } from "../queryBuilder";

export interface NewRaidStrike {
  userId: string;
  date: string;
  strikeNo: number;
  damage: number;
  puzzleDamage: number;
  at: Date;
  /** In slot order. */
  units: readonly { unitId: number; star: number; isTrial: boolean }[];
}

/** Writes the strike and its team. */
export async function insert(trx: Executor, strike: NewRaidStrike): Promise<void> {
  const date = dateValue(strike.date);
  const result = await queryBuilder(trx)
    .insertInto("raid_strike")
    .values({
      user_id: strike.userId,
      date,
      strike_no: strike.strikeNo,
      damage: strike.damage,
      puzzle_damage: strike.puzzleDamage,
      created_at: strike.at,
    })
    .executeTakeFirstOrThrow();
  const strikeId = Number(result.insertId);
  await queryBuilder(trx)
    .insertInto("raid_strike_unit")
    .values(
      strike.units.map((unit, slot) => ({
        strike_id: strikeId,
        slot,
        user_id: strike.userId,
        date,
        unit_id: unit.unitId,
        star: unit.star,
        is_trial: unit.isTrial ? 1 : 0,
      }))
    )
    .execute();
}

/** The characters the player has already fielded that day. */
export async function listUsedUnitIds(
  userId: string,
  date: string,
  trx?: Executor | null
): Promise<number[]> {
  const rows = await queryBuilder(trx)
    .selectFrom("raid_strike_unit")
    .select("unit_id")
    .where("user_id", "=", userId)
    .where("date", "=", dateValue(date))
    .execute();
  return rows.map(row => row.unit_id);
}
