import { randomBytes } from "node:crypto";

/** A random number in [0, 1), from the operating system's secure source. */
export function secureRandom(): number {
  return randomBytes(4).readUInt32BE(0) / 2 ** 32;
}
