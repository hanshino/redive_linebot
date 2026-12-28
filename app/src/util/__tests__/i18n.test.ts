import type * as I18nModule from "../i18n";

// setup.ts mocks the module for every other test.
const i18n = jest.requireActual<typeof I18nModule>("../i18n");

it("fills the placeholders, and shows player input as typed", () => {
  expect(i18n.__("message.coupon.not_found", { code: "A&B/<c> $& {{ code }}" })).toBe(
    "找不到兌換碼 A&B/<c> $& {{ code }}"
  );
  expect(i18n.__("message.subscribe.effects_row_positive", { type: "每日寶石", value: 10 })).toBe(
    "+ 每日寶石 +10"
  );
});

it("leaves out a placeholder with no replacement", () => {
  expect(i18n.__("message.coupon.not_found")).toBe("找不到兌換碼 ");
});

it("gives back a key that is missing or names a section", () => {
  expect(i18n.__("message.coupon.nope")).toBe("message.coupon.nope");
  expect(i18n.__("message.coupon")).toBe("message.coupon");
  expect(i18n.__("constructor.name")).toBe("constructor.name");
});

it("lists the texts of a key that holds several", () => {
  expect(i18n.list("message.whos_problem_only_one")).toContain("好了啦，就你在搞");
  expect(i18n.list("message.coupon.not_found")).toEqual([]);
});
