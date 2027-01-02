import { nextRewardOf, rewardOf } from "../raidReward";

test.each([
  [false, [100, 300, 350, 400, 450, 500, 500]],
  [true, [1000, 3000, 3500, 4000, 4000]],
])("the reward grows with each kill up to a limit (final boss: %s)", (isFinal, rewards) => {
  expect(rewards.map((_, kills) => rewardOf(isFinal, kills))).toEqual(rewards);
});

test("says what one more kill is worth, until the limit", () => {
  expect(nextRewardOf(false, 0)).toBe(300);
  expect(nextRewardOf(false, 4)).toBe(500);
  expect(nextRewardOf(false, 5)).toBeNull();
  expect(nextRewardOf(true, 3)).toBeNull();
});
