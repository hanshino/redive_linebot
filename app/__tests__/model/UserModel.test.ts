import * as UserModel from "../../src/model/application/UserModel";
import { mysql } from "../../src/util/mysql";

jest.mock("../../src/util/mysql", () => ({
  mysql: {
    raw: jest.fn(),
  },
}));

const raw = jest.mocked(mysql.raw);

describe("UserModel.getProfile", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns { displayName, pictureUrl } when row exists", async () => {
    raw.mockResolvedValueOnce([[{ display_name: "Alice", picture_url: "https://x/a.png" }]]);

    const result = await UserModel.getProfile("Uabc");
    expect(result).toEqual({ displayName: "Alice", pictureUrl: "https://x/a.png" });
    expect(mysql.raw).toHaveBeenCalledWith(
      "select `display_name`, `picture_url` from `user` where `platform_id` = ?",
      ["Uabc"]
    );
  });

  it("returns null when no row found", async () => {
    raw.mockResolvedValueOnce([[]]);

    const result = await UserModel.getProfile("Uunknown");
    expect(result).toBeNull();
  });

  it("returns null when display_name is null in DB", async () => {
    raw.mockResolvedValueOnce([[{ display_name: null, picture_url: null }]]);

    const result = await UserModel.getProfile("Ublank");
    expect(result).toBeNull();
  });
});
