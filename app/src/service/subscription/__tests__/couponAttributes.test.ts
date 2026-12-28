import { invalidFields, isCouponAttributes } from "../couponAttributes";

const valid = {
  code: "XMAS",
  startAt: "2026-06-15T00:00:00Z",
  endAt: "2026-06-16T00:00:00+08:00",
  reward: 1,
};

it("accepts a coupon whose fields are all right", () => {
  expect(isCouponAttributes(valid)).toBe(true);
  expect(isCouponAttributes({ ...valid, code: "A".repeat(50) })).toBe(true);
});

it("names every field that is missing", () => {
  expect(invalidFields({})).toEqual(["code", "startAt", "endAt", "reward"]);
});

it.each([
  ["an empty code", "code", ""],
  ["a code over 50 characters", "code", "A".repeat(51)],
  ["a code that is a number", "code", 123],
  ["a time without an offset", "startAt", "2026-06-15T00:00:00"],
  ["a date without a time", "startAt", "2026-06-15"],
  ["a date the calendar does not have", "endAt", "2026-02-30T00:00:00Z"],
  ["a time that is a number", "endAt", 1_780_000_000_000],
  ["a reward of nothing", "reward", 0],
  ["a reward that is text", "reward", "500"],
  ["an endless reward", "reward", Infinity],
])("refuses %s", (_what, field, value) => {
  expect(invalidFields({ ...valid, [field]: value })).toEqual([field]);
});
