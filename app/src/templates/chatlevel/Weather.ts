import {
  card,
  chip,
  heading,
  hint,
  label,
  note,
  openUri,
  panel,
  primaryButton,
  row,
  secondaryButton,
} from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { describeEffects, type WeatherEffects } from "../../util/weatherEffectText";
import { ACTION, CHERRY, PAPER, SUCCESS } from "../common/theme";

export interface WeatherCard {
  date: string;
  weather: {
    category: string;
    name: string;
    flavor_text: string;
    effects: WeatherEffects;
    protection_name: string | null;
    protection_cost: number | null;
  };
  /** 使用者當日防護列或 null */
  protection: { protection_name: string } | null;
  godStoneBalance: number;
  /** 由 controller 傳入的 LIFF 連結 */
  liffUri: string;
  /** 防護購買總開關；關閉時隱藏購買相關文案/CTA */
  purchaseEnabled?: boolean;
}

export function generateWeatherBubble({
  date,
  weather,
  protection,
  godStoneBalance,
  liffUri,
  purchaseEnabled = true,
}: WeatherCard): FlexBubble {
  const isDebuff = weather.category === "debuff";
  const activeProtection = isDebuff ? protection : null;
  const needsProtection = isDebuff && activeProtection === null && purchaseEnabled;
  const rewardsSilence = Boolean(weather.effects.silence_burst);
  const effects = describeEffects(weather.effects);
  const effectText = effects.length === 0 ? "無" : effects.join("、");

  const body: FlexNode[] = [
    row(
      [
        heading(weather.name, "paper", { size: "lg", flex: 1, wrap: true }),
        chip(isDebuff ? "減益" : "增益", isDebuff ? CHERRY.main : SUCCESS.main, ACTION.text),
      ],
      { spacing: "md", alignItems: "center" }
    ),
    note(weather.flavor_text),
    panel([
      label(`效果：${effectText}`, "paper", {
        wrap: true,
        weight: "bold",
        ...(activeProtection ? { color: PAPER.textMuted, decoration: "line-through" } : {}),
      }),
    ]),
  ];

  if (activeProtection) {
    body.push(hint(`已防護：${activeProtection.protection_name}（今日有效）`));
  } else if (needsProtection) {
    body.push(
      hint(
        `尚未防護。${String(weather.protection_name)} 需要 ${String(weather.protection_cost)} 女神石，你有 ${String(godStoneBalance)}。`
      )
    );
  } else if (isDebuff) {
    body.push(hint("今日為減益天氣。"));
  } else {
    body.push(
      hint(rewardsSilence ? "越久沒發言，下一句的經驗越重。" : "今日為增益天氣，無需防護。")
    );
  }

  return card({
    size: "kilo",
    title: "今日天氣",
    aside: date,
    body,
    actions: [
      needsProtection
        ? primaryButton("前往購買防護", openUri("前往購買防護", liffUri))
        : secondaryButton("查看經驗歷程", openUri("查看經驗歷程", liffUri)),
    ],
  });
}
