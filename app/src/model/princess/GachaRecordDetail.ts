// `gacha_record_detail`: one row per character a draw gave.
import type { Insertable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { GachaRecordDetail as GachaRecordDetailTable } from "../schema.generated";

export type NewGachaRecordDetail = Pick<
  Insertable<GachaRecordDetailTable>,
  "gacha_record_id" | "user_id" | "character_id" | "star" | "is_new"
>;

export async function insertMany(
  details: readonly NewGachaRecordDetail[],
  trx?: Executor | null
): Promise<void> {
  if (details.length === 0) return;
  await queryBuilder(trx).insertInto("gacha_record_detail").values(details).execute();
}
