import * as Advertisement from "../model/application/Advertisement";
import type { AdvertisementRow, NewAdvertisement } from "../model/application/Advertisement";

/** Stores the ad and reads it back as saved. */
export async function addAdvertisement(ad: NewAdvertisement): Promise<AdvertisementRow> {
  await Advertisement.create(ad);
  const saved = await Advertisement.findLatestByTitle(ad.title);
  if (!saved) throw new Error("The advertisement was not found after saving it");
  return saved;
}
