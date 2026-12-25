import { randomBytes } from "node:crypto";

/** A random number in [0, 1), from the operating system's secure source. */
export function secureRandom(): number {
  return randomBytes(4).readUInt32BE(0) / 2 ** 32;
}

/** A random whole number from one bound to the other, whichever is larger; the bounds come up half as often. */
export function randomBetween(a: number, b: number): number {
  const min = Math.min(a, b);
  return Math.round(secureRandom() * (Math.max(a, b) - min) + min);
}

/** One of `items`, picked with randomBetween; undefined when there are none. */
export function randomItem<T>(items: readonly T[]): T | undefined {
  return items[randomBetween(0, items.length - 1)];
}
