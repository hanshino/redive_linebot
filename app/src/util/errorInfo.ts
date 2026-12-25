export interface ErrorInfo {
  code: unknown;
  errno: unknown;
  sqlMessage: string;
  message: string | undefined;
  /** What a validator found wrong, when the error lists it. */
  errors: unknown;
}

/** The code of something caught ("ER_DUP_ENTRY"), for a log line. */
export function errorCodeText(error: unknown): string {
  const { code } = errorInfo(error);
  return typeof code === "string" && code !== "" ? code : "UNKNOWN";
}

const DRIVER_ERROR_CODES: ReadonlySet<unknown> = new Set([
  "ER_DUP_ENTRY",
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
  "ECONNRESET",
  "PROTOCOL_CONNECTION_LOST",
]);

/**
 * The code of something caught, only when it is a known database driver code. For errors around
 * private data: nothing guarantees that `code` is a short string, and the message can carry the
 * SQL with its bindings, so everything else is logged as `fallback`.
 */
export function driverErrorCode(error: unknown, fallback: string): string {
  const { code } = errorInfo(error);
  return typeof code === "string" && DRIVER_ERROR_CODES.has(code) ? code : fallback;
}

/** The fields callers look at on something caught. Anything can be thrown, so each is read safely. */
export function errorInfo(error: unknown): ErrorInfo {
  const fields: Record<string, unknown> =
    typeof error === "object" && error !== null
      ? {
          code: "code" in error ? error.code : undefined,
          errno: "errno" in error ? error.errno : undefined,
          sqlMessage: "sqlMessage" in error ? error.sqlMessage : undefined,
          message: "message" in error ? error.message : undefined,
          errors: "errors" in error ? error.errors : undefined,
        }
      : {};
  const { code, errno, sqlMessage, message, errors } = fields;
  return {
    code,
    errno,
    sqlMessage: typeof sqlMessage === "string" ? sqlMessage : "",
    message: typeof message === "string" ? message : undefined,
    errors,
  };
}
