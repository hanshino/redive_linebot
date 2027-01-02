import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { generateRaidBoard, generateRaidClosed, type RaidBoardCard } from "../RaidBoard";

const ROOT = path.resolve(__dirname, "../../../../..");

function cardOf(today: Partial<RaidBoardCard["today"]> = {}, damage: RaidBoardCard["damage"] = []) {
  return JSON.stringify(
    generateRaidBoard({
      today: {
        event: { name: "深夜廚房" },
        bossName: "鐵鍋龜",
        bossImage: "/art/raid/magic-shield.webp",
        dayNo: 1,
        puzzle: { weakness: "magic", move: "shield", slot: 1 },
        boss: { isFinal: false, maxHp: 1000, remainingHp: 1, kills: 0 },
        ...today,
      },
      damage,
      puzzle: damage,
      liffUri: "https://liff.example/worldboss",
    })
  );
}

test("every boss picture of the site has the JPEG the cards show", () => {
  const pictures = readdirSync(path.join(ROOT, "frontend/public/art/raid"));
  expect(pictures.length).toBeGreaterThan(0);
  for (const picture of pictures) {
    const jpeg = picture.replace(/\.webp$/, ".jpg");
    expect([jpeg, existsSync(path.join(ROOT, "app/bot-assets/flex/raid", jpeg))]).toEqual([
      jpeg,
      true,
    ]);
  }
});

test("a boss never reads 0%, and says how often it was beaten once it was", () => {
  expect(cardOf()).toContain("剩 1%");
  expect(cardOf()).not.toContain("已討伐");
  const boss = { isFinal: false, maxHp: 1000, remainingHp: 900, kills: 2 };
  expect(cardOf({ boss })).toContain("已討伐 2 次");
  expect(cardOf({ boss, bossImage: null })).toContain("已討伐 2 次");
});

test("a boss without a picture of its own gets no hero", () => {
  expect(cardOf({ bossImage: null })).not.toContain('"hero"');
});

test("shows the leaders once somebody has struck", () => {
  expect(cardOf()).toContain("今天還沒有人出刀");
  const card = cardOf({}, [{ name: "阿凱", score: 5 }]);
  expect(card).toContain("阿凱");
  expect(card).not.toContain("今天還沒有人出刀");
});

test("the preview shows the final boss and the story", () => {
  const card = JSON.stringify(
    generateRaidClosed({
      upcoming: {
        name: "深夜廚房",
        announcement: "廚具暴走了",
        bossName: "焦糖魔王",
        bossImage: "/art/raid/caramel-king.webp",
        startDate: "2027-01-08",
      },
      liffUri: "https://liff.example/worldboss",
    })
  );
  for (const part of ["01/08 開打", "大王 焦糖魔王", "廚具暴走了", "flex/raid/caramel-king.jpg"]) {
    expect(card).toContain(part);
  }
});
