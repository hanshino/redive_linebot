export interface ErrorInfo {
  code: unknown;
  errno: unknown;
  sqlMessage: string;
  message: string | undefined;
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
        }
      : {};
  const { code, errno, sqlMessage, message } = fields;
  return {
    code,
    errno,
    sqlMessage: typeof sqlMessage === "string" ? sqlMessage : "",
    message: typeof message === "string" ? message : undefined,
  };
}
