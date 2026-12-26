import fs from "fs";
import path from "path";
import { flexIcon, ICON_NAMES } from "../flexIcon";

const DIRECTORY = path.join(__dirname, "../../../bot-assets/flex/icon");

describe("flexIcon", () => {
  it.each(ICON_NAMES)("has %s in cocoa and in white", name => {
    expect(fs.existsSync(path.join(DIRECTORY, `${name}.png`))).toBe(true);
    expect(fs.existsSync(path.join(DIRECTORY, `${name}-white.png`))).toBe(true);
  });

  it("is white only beside white text", () => {
    expect(flexIcon("house", "#FFFFFF")).toContain("/flex/icon/house-white.png");
    expect(flexIcon("house", "#493329")).toContain("/flex/icon/house.png");
    expect(flexIcon("house")).toContain("/flex/icon/house.png");
  });
});
