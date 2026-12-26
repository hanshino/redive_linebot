/**
 * 存放通用函式庫
 */

import { envText } from "../../util/env";
import { flexAsset } from "../../util/flexAsset";
import {
  card,
  column,
  divider,
  heading,
  iconImage,
  note,
  openUri,
  panel,
  primaryButton,
  row,
} from "../../util/flexKit";
import type { IconName } from "../../util/flexIcon";
import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { PAPER } from "./theme";

export type { FlexBubble, FlexNode };

/** One link of genLinkMenu. */
export interface LinkMenuItem {
  icon: IconName;
  title: string;
  subtitle: string;
  url: string;
}

export interface LinkMenu {
  title: string;
  items: readonly LinkMenuItem[];
}

export interface EntryCard {
  /** A picture in app/bot-assets/flex */
  art: string;
  title: string;
  subtitle: string;
  /** What the button says */
  cta: string;
  url: string;
}

/** Fill the {name} placeholders of `strData`, whatever their case, from `mapData`. */
export function assemble(mapData: Readonly<Record<string, unknown>>, strData: string): string {
  const values = new Map(
    Object.entries(mapData).map(([key, value]) => [`{${key.toLowerCase()}}`, value])
  );
  const placeholders = new RegExp([...values.keys()].join("|"), "gi");
  return strData.replace(placeholders, matched => String(values.get(matched.toLowerCase())));
}

const LIFF_ID_VARIABLES: Readonly<Record<string, string>> = {
  compact: "LINE_LIFF_COMPACT_ID",
  full: "LINE_LIFF_FULL_ID",
  tall: "LINE_LIFF_TALL_ID",
};

/**
 * 取得Liff網址
 * @param type compact, full, tall；其他值（或該尺寸未設定）使用 LINE_LIFF_ID
 * @param path 路徑
 */
export function getLiffUri(type: string, path = ""): string {
  const defaultId = String(process.env["LINE_LIFF_ID"]);
  const variable = LIFF_ID_VARIABLES[type.toLowerCase()];
  const id = variable === undefined ? defaultId : envText(variable, defaultId);
  return `https://liff.line.me/${id}${path}`;
}

function menuRow({ icon, title, subtitle, url }: LinkMenuItem): FlexNode {
  return row(
    [
      column([iconImage(icon, "22px")], {
        width: "36px",
        height: "36px",
        flex: 0,
        backgroundColor: PAPER.slot,
        cornerRadius: "12px",
        justifyContent: "center",
      }),
      column([heading(title), note(subtitle)], { flex: 1, justifyContent: "center" }),
      { type: "text", text: "›", color: PAPER.textMuted, size: "xl", flex: 0, gravity: "center" },
    ],
    { spacing: "md", paddingAll: "12px", alignItems: "center", action: openUri(title, url) }
  );
}

/** 產出整合式連結目錄 bubble（單一 bubble，條列多個連結）。 */
export function genLinkMenu({ title, items }: LinkMenu): FlexBubble {
  const rows = items.flatMap((item, index) =>
    index === 0 ? [menuRow(item)] : [divider(), menuRow(item)]
  );
  return card({ title, body: [panel(rows, { paddingAll: "none", spacing: "none" })] });
}

/** 入口卡：一張圖、一句話、一顆開 LIFF 頁的按鈕。 */
export function genEntryCard({ art, title, subtitle, cta, url }: EntryCard): FlexBubble {
  return card({
    size: "kilo",
    title,
    body: [
      row(
        [
          column([{ type: "image", url: flexAsset(art), size: "full", aspectRatio: "1:1" }], {
            width: "72px",
            height: "72px",
            flex: 0,
            cornerRadius: "14px",
          }),
          note(subtitle, { size: "sm", gravity: "center", flex: 1 }),
        ],
        { spacing: "lg", alignItems: "center", action: openUri(cta, url) }
      ),
    ],
    actions: [primaryButton(cta, openUri(cta, url))],
  });
}
