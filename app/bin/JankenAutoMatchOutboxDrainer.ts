import * as JankenAutoMatchOutboxService from "../src/service/janken/JankenAutoMatchOutboxService";
import type { DrainResult } from "../src/service/janken/JankenAutoMatchOutboxService";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<DrainResult> {
  const result = await JankenAutoMatchOutboxService.drain();
  DefaultLogger.info(
    `[JankenAutoMatchOutboxDrainer] processed=${String(result.processed)} failed=${String(result.failed)}`
  );
  return result;
}
