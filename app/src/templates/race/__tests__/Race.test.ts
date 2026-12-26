import { generateRaceCarousel, type RaceCard } from "../Race";

const race: RaceCard = {
  raceData: { status: "running", round: 3, betting_end_at: null },
  runners: [],
  events: [],
  odds: [],
};

function titles(races: readonly RaceCard[]): string[] {
  return generateRaceCarousel(races).contents.contents.map(({ header }) => {
    const [, title] = /"text":"([^"]+)"/.exec(JSON.stringify(header)) ?? [];
    return title ?? "";
  });
}

describe("generateRaceCarousel", () => {
  it("opens on the race and ends with the rules", () => {
    expect(titles([race])).toEqual(["蘭德索爾盃", "戰況播報", "遊戲說明"]);
  });

  it("keeps the rules within LINE's 12 bubbles", () => {
    const shown = titles(Array.from({ length: 7 }, () => race));
    expect(shown).toHaveLength(12);
    expect(shown.at(-1)).toBe("遊戲說明");
  });
});
