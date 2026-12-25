import type knexfile from "../../knexfile";
import type * as Mysql from "../../src/util/mysql";

describe("MySQL BIGINT configuration", () => {
  test("preserves unsafe BIGINT as strings while keeping safe BIGINT as numbers", () => {
    jest.isolateModules(() => {
      const knex = jest.fn((options: { connection: object }) => ({
        client: { config: options },
        destroy: jest.fn(),
        on: jest.fn(),
        // The module checks the session time zone as it loads.
        raw: jest.fn().mockResolvedValue([[{ offset: "08:00:00" }]]),
      }));
      jest.doMock("knex", () => ({ knex }));
      jest.doMock("../../src/util/queryProfiler", () => ({ attach: jest.fn() }));

      // setup.ts mocks util/mysql for every test: the real module has to be asked for, or
      // nothing below would ever look at the connection options.
      jest.requireActual<typeof Mysql>("../../src/util/mysql");

      expect(knex).toHaveBeenCalledTimes(1);
      const [options] = knex.mock.calls[0] ?? [];
      expect(options?.connection).toMatchObject({ supportBigNumbers: true });
      expect(options?.connection).not.toHaveProperty("bigNumberStrings");
    });
  });

  test("uses the same parsing contract for migrations", () => {
    const config = jest.requireActual<typeof knexfile>("../../knexfile");

    expect(config.connection).toMatchObject({ supportBigNumbers: true });
    expect(config.connection).not.toHaveProperty("bigNumberStrings");
  });
});
