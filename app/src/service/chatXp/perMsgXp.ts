export function computePerMsgXp({
  base,
  cooldownRate,
  groupBonus,
  status,
}: {
  base: number;
  cooldownRate: number;
  groupBonus: number;
  status: { blessings?: readonly number[] | null };
}): { raw: number; blessing1Mult: number } {
  const blessing1Mult = status.blessings?.includes(1) === true ? 1.08 : 1.0;
  const raw = Math.round(base * cooldownRate * groupBonus * blessing1Mult);
  return { raw, blessing1Mult };
}
