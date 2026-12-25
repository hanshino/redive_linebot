// The request schemas. The ones a handler checks a request with are exported compiled, as type
// guards; the rest are registered by name on `ajv`.
import { ajv } from "../util/ajv";
import { marketDetailSchema } from "./application/MarketDetail";
import { paginationSchema } from "./application/pagination";
import searchSchema from "./search.json";

/** The body that opens a private trade. The schema requires no field and lets others through. */
export interface TradeRequest {
  targetId?: string;
  itemId?: number;
  charge?: number;
  [field: string]: unknown;
}

export interface PaginationQuery {
  page?: string;
  per_page?: string;
  order?: "asc" | "desc";
  order_by?: string;
}

ajv.addSchema(searchSchema, "search");

export const validateTradeRequest = ajv.compile<TradeRequest>(marketDetailSchema);
export const validatePagination = ajv.compile<PaginationQuery>(paginationSchema);

export { ajv };
