/**
 * The fields of a JSON request body, each still to be checked. A request that carries no body
 * throws: it is one no client of ours makes.
 */
export function bodyFields(body: unknown): Readonly<Record<string, unknown>> {
  if (body === undefined || body === null) throw new TypeError("The request has no body");
  return { ...body };
}
