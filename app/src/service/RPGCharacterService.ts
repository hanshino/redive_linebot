import { random, sample } from "lodash";

/** One band of critical multipliers, drawn with weight `rate` against the other bands. */
interface CriticalConfig {
  min: number;
  max: number;
  rate: number;
}

export interface Skill {
  name: string;
  description: string;
  cost: number;
  /** 傷害倍率 */
  rate: number;
  /** 暴擊機率（%）；沒有暴擊的技能不帶此欄位 */
  criticalRate?: number;
  criticalConfig?: CriticalConfig[];
}

interface CharacterOptions {
  level: number | null;
}

function makeCriticalConfig(min: number, max: number, rate: number): CriticalConfig {
  return { min, max, rate };
}

/** The base job, and the combat formulas every job shares. */
export class Adventurer {
  public static readonly key: string = "adventurer";

  public readonly key: string = Adventurer.key;
  public readonly level: number;
  public readonly skillOne: Skill = {
    name: "奮力揮擊",
    description: "傾盡全力的一擊，造成 1.2 倍傷害",
    cost: 8,
    rate: 1.2,
  };

  public constructor({ level }: CharacterOptions) {
    this.level = level ?? 0;
  }

  public attack(): number {
    return this.getStandardDamage();
  }

  public getStandardDamage(): number {
    return Math.floor(Math.pow(this.level, 2)) + this.level * 10;
  }

  /** 熟練度補正：基礎傷害在 90%~110% 之間浮動 */
  public getNormalDamage(): number {
    const proficiencyRate = random(90, 110, true) / 100;
    return Math.floor(this.getStandardDamage() * proficiencyRate);
  }

  public getSkillOneDamage(): number {
    const { rate, criticalRate, criticalConfig } = this.skillOne;
    const damage = Math.floor(this.getNormalDamage() * rate);
    if (criticalRate === undefined || criticalConfig === undefined) return damage;
    if (!this.isCritical(criticalRate)) return damage;
    return Math.floor(damage * this.calculateCriticalBonus(criticalConfig));
  }

  public isCritical(rate = 10): boolean {
    return random(0, 100, true) < rate;
  }

  /** 計算暴擊加成 */
  public calculateCriticalBonus(configList: CriticalConfig[]): number {
    const weighted = configList.flatMap(config => Array<CriticalConfig>(config.rate).fill(config));
    const drawn = sample(weighted);
    if (!drawn) throw new Error("A critical hit needs at least one critical config");
    return random(drawn.min, drawn.max, true);
  }
}

export class Swordman extends Adventurer {
  public static override readonly key: string = "swordman";

  public override readonly key = Swordman.key;
  public override readonly skillOne: Skill = {
    name: "震地斬擊",
    description: "穩定的重擊，造成 1.8 倍傷害",
    cost: 10,
    rate: 1.8,
  };
}

export class Mage extends Adventurer {
  public static override readonly key: string = "mage";

  public override readonly key = Mage.key;
  public override readonly skillOne: Skill = {
    name: "元素之力",
    description: "低消耗的魔法攻擊，容易產生爆擊",
    cost: 7,
    rate: 0.7,
    criticalRate: 25,
    criticalConfig: [
      makeCriticalConfig(1.8, 2.2, 60),
      makeCriticalConfig(2.2, 2.6, 25),
      makeCriticalConfig(2.6, 3.0, 12),
      makeCriticalConfig(3.0, 3.5, 3),
    ],
  };
}

export class Thief extends Adventurer {
  public static override readonly key: string = "thief";

  public override readonly key = Thief.key;
  public override readonly skillOne: Skill = {
    name: "致命一擊",
    description: "高風險高回報的攻擊，有機會造成巨額傷害",
    cost: 20,
    rate: 2.1,
    criticalRate: 50,
    criticalConfig: [
      makeCriticalConfig(1.2, 1.5, 10),
      makeCriticalConfig(1.5, 2.0, 25),
      makeCriticalConfig(2.0, 2.8, 35),
      makeCriticalConfig(2.8, 3.8, 25),
      makeCriticalConfig(3.8, 5.0, 5),
    ],
  };
}

/** The character playing `jobKey`; an unknown job plays as an adventurer. */
export function make(jobKey: string, { level }: CharacterOptions): Adventurer {
  switch (jobKey) {
    case Swordman.key:
      return new Swordman({ level });
    case Mage.key:
      return new Mage({ level });
    case Thief.key:
      return new Thief({ level });
    default:
      return new Adventurer({ level });
  }
}
