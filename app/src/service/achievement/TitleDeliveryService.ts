import * as Inventory from "../../model/inventory/Inventory";
import * as JankenTitleCandidate from "../../model/janken/JankenTitleCandidate";
import * as Title from "../../model/achievement/Title";
import * as UserModel from "../../model/user/User";
import * as UserTitle from "../../model/achievement/UserTitle";
import { transaction, type Transaction } from "../../model/queryBuilder";
import * as StoneLedgerService from "../stone/StoneLedgerService";

// Best first: the player in place N gets the title at index N.
const COLLECTOR_KEYS = ["gacha_king_1", "gacha_king_2", "gacha_king_3"];
const RICH_KEYS = ["gacha_rich_1", "gacha_rich_2", "gacha_rich_3"];

const JANKEN_TITLES = [
  { key: "janken_king", column: "rating", direction: "desc" },
  { key: "janken_loser", column: "lose", direction: "desc" },
  { key: "janken_drawer", column: "draw", direction: "desc" },
  { key: "janken_ruki", column: "rating", direction: "asc" },
] as const;

/** Reassigns every ranking title, all or nothing. World Boss titles are kept: a season grants them. */
export async function deliverTitles(): Promise<void> {
  await transaction(async trx => {
    await UserTitle.clearAllExcept("worldboss_", trx);
    await deliverGachaTitles(trx);
    await deliverJankenTitles(trx);
  });
}

async function deliverGachaTitles(trx: Transaction): Promise<void> {
  await grantByPlace(COLLECTOR_KEYS, await Inventory.topCollectors(3, trx), trx);
  await grantByPlace(RICH_KEYS, await StoneLedgerService.topBalances({ limit: 3, trx }), trx);
}

async function grantByPlace(
  titleKeys: readonly string[],
  ranked: readonly { userId: string }[],
  trx: Transaction
): Promise<void> {
  for (const [place, titleKey] of titleKeys.entries()) {
    const holder = ranked[place];
    if (!holder) return;
    const title = await Title.findByKey(titleKey, trx);
    const user = await UserModel.findByPlatformId(holder.userId, trx);
    if (title && user) await UserTitle.grantByPlatformId(user.platform_id, title.id, trx);
  }
}

async function deliverJankenTitles(trx: Transaction): Promise<void> {
  for (const { key, column, direction } of JANKEN_TITLES) {
    const title = await Title.findByKey(key, trx);
    if (!title) continue;
    const userId = await JankenTitleCandidate.findFirstBy(column, direction, trx);
    if (userId !== null) await UserTitle.grantByPlatformId(userId, title.id, trx);
  }
}
