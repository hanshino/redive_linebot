import "../src/util/loadEnv";
import fs from "node:fs";
import path from "node:path";
import moment from "moment";
import * as PrestigeRollbackService from "../src/service/chatlevel/PrestigeRollbackService";
import {
  RollbackAbort,
  type RollbackAudit,
} from "../src/service/chatlevel/PrestigeRollbackService";
import { errorInfo } from "../src/util/errorInfo";
import { DefaultLogger } from "../src/util/Logger";

export { RollbackAbort };

/** @returns the file written, or null when it could not be */
function writeAuditLog(audit: RollbackAudit): string | null {
  const logDir = path.resolve(__dirname, "../logs");
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const stamp = moment(audit.started_at).format("YYYYMMDD-HHmmss");
    const file = path.join(logDir, `rollback-prestige-${stamp}.log`);
    fs.writeFileSync(file, JSON.stringify(audit, null, 2));
    return file;
  } catch (err) {
    DefaultLogger.error(
      `[rollback-prestige-system] failed to write audit log: ${String(errorInfo(err).message)}`
    );
    return null;
  }
}

export async function main(): Promise<RollbackAudit> {
  const audit = await PrestigeRollbackService.rollback();
  const logPath = writeAuditLog(audit);
  DefaultLogger.info(
    `[rollback-prestige-system] done. revoked=${String(audit.revoked_count)} inventory=${String(audit.inventory_revoked_count)}${logPath === null ? "" : ` log=${logPath}`}`
  );
  return audit;
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err: unknown) => {
      if (err instanceof RollbackAbort) {
        DefaultLogger.error(`[rollback-prestige-system] ABORT: ${err.message}`);
      } else {
        DefaultLogger.error(
          `[rollback-prestige-system] fatal: ${String(errorInfo(err).message)}`,
          err
        );
      }
      process.exit(1);
    });
}
