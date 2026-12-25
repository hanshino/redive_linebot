import { getLiffUri, type FlexBubble } from "../common";
import { SEMANTIC, SURFACE } from "../common/theme";

/** The doorway to the recap page. It carries nothing about the person who asked for it. */
export function generateEntryBubble(): FlexBubble {
  return {
    type: "bubble",
    size: "kilo",
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      contents: [
        { type: "text", text: "年度回顧", weight: "bold", size: "lg", color: SURFACE.text },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "md",
      contents: [
        {
          type: "button",
          style: "primary",
          color: SEMANTIC.primary.main,
          height: "sm",
          action: { type: "uri", label: "打開我的回顧", uri: getLiffUri("full", "/recap") },
        },
      ],
    },
  };
}
