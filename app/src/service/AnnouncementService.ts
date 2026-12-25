import * as AnnounceModel from "../model/application/AnnounceModel";
import type { Announcement } from "../model/application/AnnounceModel";

/**
 * Ten announcements, newest first. Page n skips n - 1 announcements, not n - 1 pages; a page that
 * is not a number is the first one.
 */
export async function listPage(page: string): Promise<Announcement[]> {
  const offset = Number.parseInt(String(Number(page) - 1), 10);
  if (offset < 0) throw new RangeError("Pages start at 1");
  return await AnnounceModel.getData(Number.isNaN(offset) ? 0 : offset);
}
