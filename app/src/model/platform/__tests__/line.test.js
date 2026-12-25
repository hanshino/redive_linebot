require("dotenv").config({ path: require("path").resolve(__dirname, "../../../../../.env") });
jest.unmock("../../../util/mysql");
const { mysql } = jest.requireActual("../../../util/mysql");
const line = require("../line");

// Read-only against the real schema: catches stale table prefixes such as the
// pre-rename "MessageRecord." that made the query throw for every group.
describe("line.getGroupSpeakRank", () => {
  afterAll(() => mysql.destroy());

  test("runs against the snake_case tables", async () => {
    const rows = await line.getGroupSpeakRank("C" + "0".repeat(32));
    expect(rows).toEqual([]);
  });
});
