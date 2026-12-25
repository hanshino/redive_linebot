import path from "path";
import dotenv from "dotenv";
import type * as Mysql from "../../../util/mysql";
import type * as Line from "../GroupSpeakRecord";

dotenv.config({ path: path.resolve(__dirname, "../../../../../.env") });
jest.unmock("../../../util/mysql");
// Loaded after dotenv: the pool reads its credentials from the environment as it is created.
const { mysql } = jest.requireActual<typeof Mysql>("../../../util/mysql");
const line = jest.requireActual<typeof Line>("../GroupSpeakRecord");

// Read-only against the real schema: catches stale table prefixes such as the
// pre-rename "MessageRecord." that made the query throw for every group.
describe("line.getGroupSpeakRank", () => {
  afterAll(() => mysql.destroy());

  test("runs against the snake_case tables", async () => {
    const rows = await line.getGroupSpeakRank("C" + "0".repeat(32));
    expect(rows).toEqual([]);
  });
});
