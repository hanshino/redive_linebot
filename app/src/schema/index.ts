// The request schemas, registered by name. Import `ajv` from here to look one up.
import { ajv } from "../util/ajv";
import { marketDetailSchema } from "./application/MarketDetail";
import { paginationSchema } from "./application/pagination";
import searchSchema from "./search.json";

ajv.addSchema(searchSchema, "search");
ajv.addSchema(marketDetailSchema, "marketDetail");
ajv.addSchema(paginationSchema, "pagination");

export { ajv };
