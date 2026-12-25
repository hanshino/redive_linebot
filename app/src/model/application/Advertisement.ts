import type { Selectable } from "kysely";
import { bound, queryBuilder, type Executor } from "../queryBuilder";
import type { AdMessage } from "../schema.generated";

export type AdvertisementRow = Selectable<AdMessage>;

/** The title and the sender are bound as the command line gave them. */
export interface NewAdvertisement {
  /** JSON: the LINE messages */
  message: string;
  title: unknown;
  senderName: unknown;
  senderIcon: unknown;
}

export async function create(ad: NewAdvertisement, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("ad_message")
    .values({
      message: ad.message,
      title: bound<string>(ad.title),
      sender_name: bound<string | null>(ad.senderName ?? null),
      sender_iconUrl: bound<string | null>(ad.senderIcon ?? null),
    })
    .execute();
}

export async function findLatestByTitle(
  title: unknown,
  trx?: Executor | null
): Promise<AdvertisementRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("ad_message")
    .selectAll()
    .where("title", "=", bound<string>(title))
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
}
