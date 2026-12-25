import { Ajv } from "ajv";
import addFormats from "ajv-formats";

/**
 * The configured validator, with no schemas of its own. The HTTP request schemas are registered
 * in src/schema; a service compiles the schema of a rule it owns.
 */
export const ajv = new Ajv();
addFormats(ajv);

ajv.addFormat("userId", /^U[0-9a-f]{32}$/);
