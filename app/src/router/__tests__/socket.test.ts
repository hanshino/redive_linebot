import { statistics } from "../../middleware/statistics";
import { io } from "../../util/connection";
import "../socket";

jest.mock("../../util/connection", () => {
  const namespace = {
    use: jest.fn().mockReturnThis(),
    on: jest.fn().mockReturnThis(),
    emit: jest.fn(),
  };
  return { io: { of: jest.fn(() => namespace), on: jest.fn() } };
});

it("shows the admins each LINE event with its group and player filled in", () => {
  const source = { type: "group", groupId: "G1", userId: "U1" };
  const rawEvent = { source };
  const next = jest.fn();

  const result = statistics(
    {
      event: { isText: false, source, message: null, rawEvent, _rawEvent: rawEvent },
      state: {
        groupDatas: { pictureUrl: "https://example.com/group.png" },
        userDatas: { U1: { displayName: "Alice" } },
      },
      replyText: jest.fn(),
    },
    { next }
  );

  expect(result).toBe(next);
  expect(io.of).toHaveBeenCalledWith("/admin/messages");
  expect(io.of("/admin/messages").emit).toHaveBeenCalledWith("newEvent", {
    source: {
      type: "group",
      groupId: "G1",
      userId: "U1",
      pictureUrl: "https://example.com/group.png",
      groupUrl: "https://example.com/group.png",
      displayName: "Alice",
    },
  });
});
