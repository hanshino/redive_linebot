import assert from "node:assert";
import { toPublic, toPublicList } from "../achievementPublicView";

/** The only row of a list, which has to be there. */
function first<T>(rows: readonly T[]): T {
  const [row] = rows;
  assert.ok(row !== undefined);
  return row;
}

const achievement = {
  id: 1,
  name: "秘密成就",
  description: "累計抽卡 500 次",
  condition: "secret",
  isUnlocked: true,
};

test("achievement descriptions are included only for explicitly unlocked views", () => {
  assert.strictEqual(
    toPublic(achievement, { includeDescription: true }).description,
    achievement.description
  );
  assert.ok(!Object.hasOwn(toPublic({ ...achievement, isUnlocked: false }), "description"));
  assert.ok(!Object.hasOwn(toPublic({ ...achievement, isUnlocked: undefined }), "description"));
  assert.ok(!Object.hasOwn(first(toPublicList([{ ...achievement }])), "description"));
  assert.ok(
    !Object.hasOwn(
      first(toPublicList([{ ...achievement }], { includeDescription: false })),
      "description"
    )
  );
  assert.strictEqual(
    first(toPublicList([achievement], { includeDescription: true })).description,
    achievement.description
  );
});
