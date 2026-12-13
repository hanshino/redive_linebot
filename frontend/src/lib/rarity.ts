// 稀有度 0–3：普通、稀有、史詩、傳說。顏色走 --rarity-0..3 token。
export const RARITY = [
  { label: "普通", text: "text-rarity-0", border: "border-rarity-0", bg: "bg-rarity-0" },
  { label: "稀有", text: "text-rarity-1", border: "border-rarity-1", bg: "bg-rarity-1" },
  { label: "史詩", text: "text-rarity-2", border: "border-rarity-2", bg: "bg-rarity-2" },
  { label: "傳說", text: "text-rarity-3", border: "border-rarity-3", bg: "bg-rarity-3" },
] as const;

export const rarityOf = (r: number) => RARITY[r] ?? RARITY[0];
