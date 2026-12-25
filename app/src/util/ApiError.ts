/** The JSON body of a failed request. `message`, `error` or `code` names the failure in a log. */
export interface ApiErrorBody {
  message?: unknown;
  error?: unknown;
  code?: unknown;
  [field: string]: unknown;
}

/** What the client is told about a failure nobody expected. */
export const INTERNAL_ERROR_BODY = Object.freeze({
  error: "internal_error",
  message: "系統忙碌中，請稍後再試",
});

function describe(body: ApiErrorBody): string | undefined {
  return [body.message, body.error, body.code]
    .filter(text => typeof text === "string")
    .find(text => text !== "");
}

/** A failure whose HTTP status and JSON body are already decided. The body is sent as is. */
export class ApiError extends Error {
  public constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody
  ) {
    super(describe(body) ?? `HTTP ${String(status)}`);
  }
}
