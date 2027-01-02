// Builds every user's year-in-review into year_recap. Run by hand, re-runnable (upsert):
//   node bin/YearRecapBuild.js 2026 --dry-run   # print counts + one sample, write nothing
//   node bin/YearRecapBuild.js 2026
// That is the compiled file in the image; from the source tree, run the .ts with `npx tsx`.
// The recap is only open around year end. Closed since 2027-01: to reopen it, bring back the
// `#年度回顧` command (CommandController), the /recap route (App.tsx) and its menu item (nav.ts).
import "../src/util/loadEnv";
import { format } from "node:util";
import * as YearRecapService from "../src/service/yearrecap/YearRecapService";
import { DefaultLogger } from "../src/util/logger";

export {
  assemble,
  maxWinStreak,
  percentiles,
  summarizeChat,
} from "../src/service/yearrecap/yearRecapAssembly";

export interface BuildOptions {
  /** This year when left out. */
  year?: number | undefined;
  dryRun?: boolean;
}

// The counts and the sample are this command's output, not log lines.
function print(...values: unknown[]): void {
  process.stdout.write(`${format(...values)}\n`);
}

/** @returns how many users have a recap */
export async function main({
  year = new Date().getFullYear(),
  dryRun = false,
}: BuildOptions = {}): Promise<number> {
  const recaps = await YearRecapService.build(year);

  const sections: Record<string, number> = {};
  for (const recap of recaps.values()) {
    for (const key of Object.keys(recap)) sections[key] = (sections[key] ?? 0) + 1;
  }
  print(`[YearRecapBuild] ${String(year)}: ${String(recaps.size)} users`, sections);

  if (dryRun) {
    const [first, ...others] = recaps.values();
    if (first) {
      const richest = others.reduce(
        (a, b) => (Object.keys(b).length > Object.keys(a).length ? b : a),
        first
      );
      print(JSON.stringify(richest, null, 2));
    }
    return recaps.size;
  }

  await YearRecapService.save(year, recaps);
  return recaps.size;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const yearArg = args.find(arg => /^\d{4}$/.test(arg));
  const year = Number(yearArg ?? 0);
  main({ year: year === 0 ? undefined : year, dryRun: args.includes("--dry-run") })
    .then(() => process.exit(0))
    .catch((err: unknown) => {
      DefaultLogger.error("[YearRecapBuild]", err);
      process.exit(1);
    });
}
