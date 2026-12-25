import { submitArenaChallenge } from "../../src/service/JankenService";
import { redis } from "../../src/util/redis";

describe("JankenService.submitArenaChallenge", () => {
  it("keeps an expiry on a challenge whose choice is changed", async () => {
    jest.mocked(redis.set).mockResolvedValueOnce(null).mockResolvedValueOnce("OK");
    jest
      .mocked(redis.get)
      .mockResolvedValueOnce(JSON.stringify({ challengerUserId: "Uc", choice: "rock" }));

    await expect(submitArenaChallenge("Cg", "Uh", "Uc", "paper")).resolves.toEqual({
      accepted: true,
      updated: true,
    });

    expect(redis.set).toHaveBeenLastCalledWith(
      "janken:challenge:Cg:Uh",
      JSON.stringify({ challengerUserId: "Uc", choice: "paper" }),
      { expiration: { type: "EX", value: 600 } }
    );
  });
});
