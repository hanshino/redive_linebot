import texts from "../../locales/zh_tw.json";
import { fieldsOf } from "./requestBody";

/** What the locale file holds at `key`, whose dots walk into its sections. */
function lookup(key: string): unknown {
  return key.split(".").reduce<unknown>((section, name) => fieldsOf(section)[name], texts);
}

/**
 * The zh_tw text for `key`, with `{{ name }}` filled from `replacements` as it is: LINE shows plain
 * text, so nothing is escaped. A name with no replacement is left out, and a key the locale file
 * does not have comes back as itself.
 */
export function __(
  key: string,
  replacements: Readonly<Record<string, string | number>> = {}
): string {
  const text = lookup(key);
  if (typeof text !== "string") return key;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name: string) =>
    String(replacements[name] ?? "")
  );
}

/** The texts of a key that holds a list of them, unfilled. */
export function list(key: string): readonly string[] {
  const entries = lookup(key);
  return Array.isArray(entries) ? entries.map(String) : [];
}
