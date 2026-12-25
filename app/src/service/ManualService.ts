import config from "config";
import * as AliasService from "./AliasService";
import type { Alias } from "./AliasService";

export interface Manual {
  aliases: Alias[];
  gacha: { pickupCost: number; ensureCost: number };
}

/**
 * The dynamic parts of the command manual. Command syntax itself is static (frontend); this only
 * carries what lives in Redis / config: admin-defined aliases (`!alias`) and the gacha stone costs.
 */
export async function getManual(): Promise<Manual> {
  return {
    aliases: await AliasService.listAliases(),
    gacha: {
      pickupCost: config.get<number>("gacha.pick_up_cost"),
      ensureCost: config.get<number>("gacha.ensure_cost"),
    },
  };
}
