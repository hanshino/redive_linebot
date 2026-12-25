import path from "node:path";
import i18n from "i18n";

i18n.configure({
  locales: ["zh_tw"],
  directory: path.join(process.cwd(), "locales"),
  objectNotation: true,
  indent: "  ",
  updateFiles: false,
});

i18n.setLocale("zh_tw");

/** The zh_tw text for `key`, with `{{name}}` filled from `replacements`. */
export function __(
  key: string,
  replacements: Readonly<Record<string, string | number>> = {}
): string {
  const texts = Object.entries(replacements).map(([name, value]): [string, string] => [
    name,
    typeof value === "number" ? String(value) : value,
  ]);
  return i18n.__(key, Object.fromEntries(texts));
}
