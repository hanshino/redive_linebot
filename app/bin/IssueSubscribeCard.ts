import minimist from "minimist";
import * as SubscribeCardCouponService from "../src/service/subscription/SubscribeCardCouponService";

const allowKey = [...SubscribeCardCouponService.ALLOWED_KEYS];

// What this command prints is its output, not a log line.
function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Both come from the command line, where anything can be typed. */
export async function main({
  count: requested = 1,
  key = "month",
}: {
  count?: unknown;
  key?: unknown;
}): Promise<void> {
  if (typeof key !== "string" || !allowKey.includes(key)) {
    print(`key must be one of ${allowKey.join(", ")}`);
    return;
  }

  const count = typeof requested === "number" ? parseInt(String(requested), 10) || 1 : requested;

  if (typeof count === "number" && count > SubscribeCardCouponService.MAX_ISSUE_COUNT) {
    print(`count must be less than ${String(SubscribeCardCouponService.MAX_ISSUE_COUNT)}`);
    return;
  }

  print(`Generate ${String(count)} ${key} coupon`);

  await SubscribeCardCouponService.issue({ cardKey: key, count, issuedBy: "system" });

  print("Done");
}

if (require.main === module) {
  const argv = minimist(process.argv.slice(2));
  void main({
    count: argv["count"],
    key: argv["key"],
  }).then(() => process.exit(0));
}
