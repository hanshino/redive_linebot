import * as DailyRationService from "../src/service/DailyRationService";

export async function main(): Promise<void> {
  await DailyRationService.grantDailyRations();
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
