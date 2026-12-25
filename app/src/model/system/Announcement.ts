import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { WebAnnouncement } from "../schema.generated";

export type Announcement = Pick<
  Selectable<WebAnnouncement>,
  "title" | "content" | "level" | "create_time"
>;

/** Ten announcements, newest first, after skipping `offset` of them. */
export async function getData(offset: number, trx?: Executor | null): Promise<Announcement[]> {
  return await queryBuilder(trx)
    .selectFrom("web_announcement")
    .select(["title", "content", "level", "create_time"])
    .orderBy("id", "desc")
    .limit(10)
    .offset(offset)
    .execute();
}
