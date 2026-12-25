import "../src/util/loadEnv";
import * as JankenSeasonService from "../src/service/janken/JankenSeasonService";
import type { SeasonEndResult } from "../src/service/janken/JankenSeasonService";
import { DefaultLogger } from "../src/util/Logger";

export function parseArgv(argv: readonly string[]): {
  note: string | null;
  enableRewards: boolean;
} {
  const out: { note: string | null; enableRewards: boolean } = { note: null, enableRewards: false };
  for (let i = 0; i < argv.length; i++) {
    const next = argv[i + 1];
    if (argv[i] === "--enable-rewards") out.enableRewards = true;
    else if (argv[i] === "--note" && next !== undefined) {
      out.note = next;
      i++;
    }
  }
  return out;
}

export async function main(
  argv: readonly string[] = process.argv.slice(2)
): Promise<SeasonEndResult> {
  const { note, enableRewards } = parseArgv(argv);
  DefaultLogger.info(
    `[JankenSeasonEnd] starting: note=${String(note)} enableRewards=${String(enableRewards)}`
  );
  const result = await JankenSeasonService.endCurrentAndOpenNext({
    note,
    payoutEnabled: enableRewards,
  });
  DefaultLogger.info(`[JankenSeasonEnd] done: ${JSON.stringify(result)}`);
  return result;
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      DefaultLogger.error("[JankenSeasonEnd] failed", error);
      process.exit(1);
    });
}
