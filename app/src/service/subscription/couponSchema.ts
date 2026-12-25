import { ajv } from "../../util/ajv";

/** What an admin sends to create or edit a coupon, once it passed the schema. */
export interface CouponAttributes {
  code: string;
  /** ISO 8601 */
  startAt: string;
  /** ISO 8601 */
  endAt: string;
  /** 女神石 */
  reward: number;
}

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

export const validateCouponAdd = ajv.compile<CouponAttributes>(couponAddSchema);
