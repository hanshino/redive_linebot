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
 * claims a partial object is the whole type. Name the type: inside a mock call it is not inferred.
 * `mockResolvedValue(partial<UserRow>({ id: 1 }))`
 */
export function partial<T>(fields: DeepPartial<T>): T {
  return fields as T;
}

/**
 * A value handed over as whatever type the receiver expects, unchecked. For what `partial` cannot
 * express: a member of a union, or a shape that is wrong on purpose (a malformed row, a value the
 * types forbid) because the test is about how the code copes with it.
 */
export function stub(value: unknown): never {
  return value as never;
}
