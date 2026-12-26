import { genEntryCard, getLiffUri, type FlexBubble } from "../common";

/** #年度回顧 的入口卡 */
export function generateEntryBubble(): FlexBubble {
  return genEntryCard({
    art: "miyakoOven.png",
    title: "年度回顧",
    subtitle: "你這一年在布丁屋的故事出爐了",
    cta: "打開我的回顧",
    url: getLiffUri("full", "/recap"),
  });
}
