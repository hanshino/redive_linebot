import { readFileSync } from "node:fs";
import path from "node:path";

test("the page calculates with the same rules as the server", () => {
  const source = readFileSync(path.resolve(__dirname, "../raidRules.ts"), "utf8");
  const copy = readFileSync(
    path.resolve(__dirname, "../../../../../frontend/src/pages/Worldboss/raidRules.ts"),
    "utf8"
  );
  expect(copy).toBe(source);
});
