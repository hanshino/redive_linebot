/** An environment variable, or `fallback` when it is unset or empty. */
export function envText(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}
