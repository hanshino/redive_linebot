// `sponsorship_audit`: one row for each action taken on a sponsorship.
import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { SponsorshipAudit as SponsorshipAuditTable } from "../schema.generated";

export type SponsorshipAuditRow = Selectable<SponsorshipAuditTable>;

/** @returns the new audit id */
export async function create(
  row: Insertable<SponsorshipAuditTable>,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("sponsorship_audit")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/** 該筆贊助是否已有指定 action 的 audit。 */
export async function findByAction(
  sponsorshipId: number,
  action: SponsorshipAuditRow["action"],
  trx?: Executor | null
): Promise<SponsorshipAuditRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship_audit")
    .selectAll()
    .where("sponsorship_id", "=", sponsorshipId)
    .where("action", "=", action)
    .limit(1)
    .executeTakeFirst();
}

export async function listBySponsorship(
  sponsorshipId: number,
  trx?: Executor | null
): Promise<SponsorshipAuditRow[]> {
  return await queryBuilder(trx)
    .selectFrom("sponsorship_audit")
    .selectAll()
    .where("sponsorship_id", "=", sponsorshipId)
    .orderBy("created_at", "asc")
    .execute();
}
