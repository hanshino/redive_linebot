import type { ChatUserState } from "../chatUserState";
import { selectCooldownRate } from "./cooldownTable";
import { applyDiminish } from "./diminishTier";
import { computeGroupBonus } from "./groupBonus";
import { computePerMsgXp } from "./perMsgXp";
import { applyTrialAndPermanent } from "./trialAndPermanent";
import { mult, silenceMult, type WeatherEffects } from "./weatherEffects";

export interface EventXpInput {
  event: { timeSinceLastMsg: number | null; groupCount: number };
  state: ChatUserState;
  base: number;
  effects: WeatherEffects;
  dailyRawBefore: number;
  rawDeltaSoFar: number;
  catchupMult: number;
}

export interface EventXp {
  raw: number;
  effectiveInt: number;
  cooldownRate: number;
  groupBonus: number;
  blessing1Mult: number;
  honeymoonMult: number;
  diminishFactor: number;
  trialMult: number;
  permanentMult: number;
}

/**
 * Pure per-message XP computation. `effects` is the effective weather effect map
 * ({} = neutral, reproduces pre-weather behaviour). `dailyRawBefore` + `rawDeltaSoFar`
 * feed the diminish-tier cursor; `catchupMult` is the per-batch catch-up scalar.
 */
export function computeEventXp({
  event,
  state,
  base,
  effects,
  dailyRawBefore,
  rawDeltaSoFar,
  catchupMult,
}: EventXpInput): EventXp {
  const cdMult = mult(effects, "cooldown_required_mult");
  const adjustedTime = event.timeSinceLastMsg === null ? null : event.timeSinceLastMsg / cdMult;
  const cooldownRate = selectCooldownRate(adjustedTime, state);

  const groupBonus = computeGroupBonus(event.groupCount, state) * mult(effects, "group_bonus_mult");

  const { raw: rawBase, blessing1Mult } = computePerMsgXp({
    base,
    cooldownRate,
    groupBonus,
    status: state,
  });
  const raw = rawBase * mult(effects, "raw_xp_mult") * silenceMult(effects, event.timeSinceLastMsg);

  const honeymoonMult = state.prestige_count === 0 ? 1.2 : 1.0;
  const scaledIncoming = raw * honeymoonMult;
  const scaledBefore = (dailyRawBefore + rawDeltaSoFar) * honeymoonMult;
  const { result: afterDiminish, factor: diminishFactor } = applyDiminish(
    scaledIncoming,
    scaledBefore,
    state
  );
  const {
    result: afterTrialPermanent,
    trialMult,
    permanentMult,
  } = applyTrialAndPermanent(afterDiminish, state);

  const finalEffective = afterTrialPermanent * catchupMult * mult(effects, "effective_xp_mult");
  const effectiveInt = Math.max(0, Math.round(finalEffective));

  return {
    raw,
    effectiveInt,
    cooldownRate,
    groupBonus,
    blessing1Mult,
    honeymoonMult,
    diminishFactor,
    trialMult,
    permanentMult,
  };
}
