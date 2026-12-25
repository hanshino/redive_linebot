import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { describeEffects, type WeatherEffects } from "../../util/weatherEffectText";
import { SEMANTIC, SURFACE } from "../common/theme";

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

function textNode(text: string, extra: Record<string, unknown> = {}): FlexNode {
  return { type: "text", text, wrap: true, size: "sm", color: SURFACE.text, ...extra };
}

const MUTED_NOTE = { margin: "md", size: "xs", color: SURFACE.textMuted };

export function generateWeatherBubble({
  date,
  weather,
  protection,
  godStoneBalance,
  liffUri,
  purchaseEnabled = true,
}: WeatherCard): FlexBubble {
  const isDebuff = weather.category === "debuff";
  const accent = isDebuff ? SEMANTIC.warning : SEMANTIC.success;
  const activeProtection = isDebuff ? protection : null;
  const isProtected = activeProtection !== null;
  const effects = describeEffects(weather.effects);
  const effectText = effects.length === 0 ? "無" : effects.join("、");

  const body = [
    textNode(weather.name, { weight: "bold", size: "lg" }),
    textNode(weather.flavor_text, { size: "xs", color: SURFACE.textMuted, margin: "sm" }),
    { type: "separator", margin: "md", color: SURFACE.dividerMuted },
    textNode(`效果：${effectText}`, {
      margin: "md",
      color: isProtected ? SURFACE.textDisabled : SURFACE.text,
      decoration: isProtected ? "line-through" : "none",
    }),
  ];

  if (isDebuff) {
    if (activeProtection) {
      body.push(
        textNode(`已防護 · ${activeProtection.protection_name}（今日有效）`, {
          margin: "md",
          size: "xs",
          color: SEMANTIC.info.main,
          weight: "bold",
        })
      );
    } else if (purchaseEnabled) {
      body.push(
        textNode(
          `防護：${String(weather.protection_name)} · ${String(weather.protection_cost)} 女神石`,
          MUTED_NOTE
        ),
        textNode(`尚未防護（你有 ${String(godStoneBalance)} 女神石）`, {
          size: "xs",
          color: accent.main,
          weight: "bold",
        })
      );
    } else {
      body.push(textNode("今日為減益天氣。", MUTED_NOTE));
    }
  } else {
    const rewardsSilence = Boolean(weather.effects.silence_burst);
    const note = rewardsSilence ? "越久沒發言，下一句的經驗越重。" : "今日為增益天氣，無需防護。";
    body.push(textNode(note, MUTED_NOTE));
  }

  const needsProtection = isDebuff && !isProtected && purchaseEnabled;
  const cta = needsProtection ? "前往購買防護" : "查看經驗歷程";

  return {
    type: "bubble",
    size: "kilo",
    header: {
      type: "box",
      layout: "horizontal",
      backgroundColor: accent.main,
      paddingAll: "md",
      contents: [
        { type: "text", text: "今日天氣", color: accent.contrast, weight: "bold", size: "sm" },
        {
          type: "text",
          text: date,
          color: accent.contrast,
          size: "xs",
          align: "end",
          gravity: "center",
        },
      ],
    },
    body: { type: "box", layout: "vertical", paddingAll: "lg", spacing: "sm", contents: body },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "md",
      contents: [
        {
          type: "button",
          style: needsProtection ? "primary" : "link",
          color: needsProtection ? accent.main : SEMANTIC.info.main,
          height: "sm",
          action: { type: "uri", label: cta, uri: liffUri },
        },
      ],
    },
  };
}
