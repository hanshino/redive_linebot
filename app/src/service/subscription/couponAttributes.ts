import moment from "moment";

/** What an admin sends to create or edit a coupon, once every field passed its check. */
export interface CouponAttributes {
  code: string;
  /** ISO 8601 */
  startAt: string;
  /** ISO 8601 */
  endAt: string;
  /** 女神石 */
  reward: number;
}

/** What an admin sends. Every field is validated here, not assumed. */
export type CouponInput = Readonly<Partial<Record<keyof CouponAttributes, unknown>>>;

const MAX_CODE_LENGTH = 50;

// The offset is required: without one the time would be read in the server's own zone.
const DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** The strict parse is what refuses a date the calendar does not have, such as February 30. */
const isDateTime = (value: unknown): boolean =>
  typeof value === "string" &&
  DATE_TIME.test(value) &&
  moment(value, moment.ISO_8601, true).isValid();

const CHECKS: Readonly<Record<keyof CouponAttributes, (value: unknown) => boolean>> = {
  code: value =>
    typeof value === "string" && value !== "" && Array.from(value).length <= MAX_CODE_LENGTH,
  startAt: isDateTime,
  endAt: isDateTime,
  reward: value => typeof value === "number" && Number.isFinite(value) && value >= 1,
};

/** The names of the fields that are missing or wrong. */
export function invalidFields(input: CouponInput): string[] {
  const { code, startAt, endAt, reward } = input;
  return Object.entries({ code, startAt, endAt, reward })
    .filter(([name, value]) => !CHECKS[name as keyof CouponAttributes](value))
    .map(([name]) => name);
}

export function isCouponAttributes(input: CouponInput): input is CouponAttributes {
  return invalidFields(input).length === 0;
}
