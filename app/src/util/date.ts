import moment, { type MomentInput } from "moment";

const TPE_OFFSET_MIN = 480;

export const toUtc8Date = (input: MomentInput): string =>
  moment(input).utcOffset(TPE_OFFSET_MIN).format("YYYY-MM-DD");

export const todayUtc8 = (): string => moment().utcOffset(TPE_OFFSET_MIN).format("YYYY-MM-DD");

export const yesterdayUtc8 = (): string =>
  moment().utcOffset(TPE_OFFSET_MIN).subtract(1, "day").format("YYYY-MM-DD");

// N days before today on the UTC+8 calendar, "YYYY-MM-DD". daysAgoUtc8(0) === todayUtc8().
export const daysAgoUtc8 = (n: number): string =>
  moment().utcOffset(TPE_OFFSET_MIN).subtract(n, "day").format("YYYY-MM-DD");
