const { mysql } = require("../../src/util/mysql");
const UserModel = require("../../src/model/application/UserModel");

jest.mock("../../src/util/mysql", () => ({
  mysql: {
    raw: jest.fn(),
  },
}));

describe("UserModel.getProfile", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns { displayName, pictureUrl } when row exists", async () => {
    mysql.raw.mockResolvedValueOnce([[{ display_name: "Alice", picture_url: "https://x/a.png" }]]);

    const result = await UserModel.getProfile("Uabc");
    expect(result).toEqual({ displayName: "Alice", pictureUrl: "https://x/a.png" });
    expect(mysql.raw).toHaveBeenCalledWith(
      "select `display_name`, `picture_url` from `user` where `platform_id` = ?",
      ["Uabc"]
    );
  });

  it("returns null when no row found", async () => {
    mysql.raw.mockResolvedValueOnce([[]]);

    const result = await UserModel.getProfile("Uunknown");
    expect(result).toBeNull();
  });

  it("returns null when display_name is null in DB", async () => {
    mysql.raw.mockResolvedValueOnce([[{ display_name: null, picture_url: null }]]);

    const result = await UserModel.getProfile("Ublank");
    expect(result).toBeNull();
  });
});
