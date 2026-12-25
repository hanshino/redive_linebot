const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** 13500 → "13.5K" */
export function humanNumber(value: number): string {
  return compact.format(value);
}
