import { ajv } from "../util/ajv";

/** What an admin sends to create or edit a coupon. */
const couponAddSchema = {
  type: "object",
  properties: {
    code: {
      type: "string",
      minLength: 1,
      maxLength: 50,
    },
    startAt: {
      type: "string",
      format: "date-time",
    },
    endAt: {
      type: "string",
      format: "date-time",
    },
    reward: {
      type: "number",
      minimum: 1,
    },
  },
  required: ["code", "startAt", "endAt", "reward"],
};

export const validateCouponAdd = ajv.compile(couponAddSchema);
