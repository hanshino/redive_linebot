/**
 * An optional text field as a request sent it, ready for a nullable text column: absent is null,
 * a number is stored as its digits. Anything else is a request no client of ours makes.
 */
export function optionalText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  throw new TypeError("Expected text");
}

/** The same for a column that takes no null: absent is refused too. */
export function requiredText(value: unknown): string {
  const text = optionalText(value);
  if (text === null) throw new TypeError("Expected text");
  return text;
}
