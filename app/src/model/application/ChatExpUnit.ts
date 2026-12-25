import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { ChatExpUnit as ChatExpUnitTable } from "../schema.generated";

export type ChatExpUnitRow = Selectable<ChatExpUnitTable>;

/** The level curve, lowest level first. */
export async function all(trx?: Executor | null): Promise<ChatExpUnitRow[]> {
  return await queryBuilder(trx)
    .selectFrom("chat_exp_unit")
    .selectAll()
    .orderBy("unit_level", "asc")
    .execute();
}

/**
 * 用給定的曲線資料，回傳 exp 所屬的最高等級。
 * @param rows 依 unit_level 升冪排列
 */
export function getLevelFromExp(exp: number, rows: readonly ChatExpUnitRow[]): number {
  let level = 0;
  for (const row of rows) {
    if (row.total_exp <= exp) level = row.unit_level;
    else break;
  }
  return level;
}

export function getTotalExpForLevel(level: number, rows: readonly ChatExpUnitRow[]): number | null {
  const row = rows.find(r => r.unit_level === level);
  return row ? row.total_exp : null;
}
