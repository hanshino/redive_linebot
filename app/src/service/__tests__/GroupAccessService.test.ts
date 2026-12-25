import { partial, stub } from "../../../__tests__/helpers/partial";
import * as AdminModule from "../../model/application/Admin";
import type { AdminRow } from "../../model/application/Admin";
import * as GuildModule from "../../model/application/Guild";
import * as GroupAccessService from "../GroupAccessService";

jest.mock("../../model/application/Guild", () => ({ isActiveMember: jest.fn() }));
jest.mock("../../model/application/Admin", () => ({ find: jest.fn() }));

const GuildModel = jest.mocked(GuildModule);
const AdminModel = jest.mocked(AdminModule);

const USER_ID = "U" + "a".repeat(32);
const GROUP_ID = "C" + "c".repeat(32);

beforeEach(() => {
  jest.clearAllMocks();
  GuildModel.isActiveMember.mockResolvedValue(false);
  AdminModel.find.mockResolvedValue(undefined);
});

describe("GroupAccessService.resolve", () => {
  it("non-member, non-admin -> no access", async () => {
    await expect(GroupAccessService.resolve(GROUP_ID, USER_ID)).resolves.toEqual({
      member: false,
      admin: false,
    });
    expect(GuildModel.isActiveMember).toHaveBeenCalledWith(GROUP_ID, USER_ID);
  });

  it("active member -> member and admin (LINE groups have no admin role)", async () => {
    GuildModel.isActiveMember.mockResolvedValue(true);
    await expect(GroupAccessService.resolve(GROUP_ID, USER_ID)).resolves.toEqual({
      member: true,
      admin: true,
    });
  });

  it.each(["5", "9"])("site admin with privilege %p -> admin but not member", async privilege => {
    AdminModel.find.mockResolvedValue(partial<AdminRow>({ userId: USER_ID, privilege }));
    await expect(GroupAccessService.resolve(GROUP_ID, USER_ID)).resolves.toEqual({
      member: false,
      admin: true,
    });
  });

  // The column is NOT NULL; the guard refuses a null all the same.
  it.each<string>(["1", "4", "x", stub(null)])(
    "site admin with privilege %p is not enough",
    async privilege => {
      AdminModel.find.mockResolvedValue(partial<AdminRow>({ userId: USER_ID, privilege }));
      await expect(GroupAccessService.resolve(GROUP_ID, USER_ID)).resolves.toEqual({
        member: false,
        admin: false,
      });
    }
  );

  it.each([
    [undefined, USER_ID],
    [GROUP_ID, undefined],
  ])("missing ids (%p, %p) -> no access without a lookup", async (groupId, userId) => {
    await expect(GroupAccessService.resolve(groupId, userId)).resolves.toEqual({
      member: false,
      admin: false,
    });
    expect(GuildModel.isActiveMember).not.toHaveBeenCalled();
  });
});
