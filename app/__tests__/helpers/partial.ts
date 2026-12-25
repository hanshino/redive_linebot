/** Every field optional, all the way down. */
export type DeepPartial<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer Item)[]
    ? DeepPartial<Item>[]
    : T extends object
      ? { [Key in keyof T]?: DeepPartial<T[Key]> }
      : T;

/**
 * A test double that carries only the fields the code under test reads. The one place a test
 * claims a partial object is the whole type: `mockResolvedValue(partial({ id: 1 }))`.
 */
export function partial<T>(fields: DeepPartial<T>): T {
  return fields as T;
}
