/**
 * 存放通用函式庫
 */

import { envText } from "../../util/env";
import { PALETTE, SEMANTIC, SURFACE, TINT } from "./theme";

/** A node of a LINE Flex message: its fields depend on `type`. */
export interface FlexNode {
  type: string;
  [field: string]: unknown;
}

/** One card: what a Flex message or a carousel holds. */
export interface FlexBubble extends FlexNode {
  type: "bubble";
}

interface LinkTheme {
  solid: string;
  soft: string;
}

/** One link of genLinkMenu. */
export interface LinkMenuItem {
  icon: string;
  title: string;
  subtitle?: string;
  url: string;
  /** A LINK_THEMES name; an unknown one falls back to primary. */
  theme?: string;
}

export interface LinkMenu {
  title: string;
  subtitle?: string;
  /** 標題區塊背景色，預設品牌主色（宮子青） */
  headerColor?: string;
  items: LinkMenuItem[];
}

export interface ActionCard extends LinkMenuItem {
  /** 按鈕文字，預設「前往」 */
  cta?: string;
}

// 主題名稱沿用舊名（indigo 等）以免呼叫端壞掉，色值一律取自 theme.ts；
// 預設（含 indigo）為品牌主色宮子青。
const PRIMARY_THEME: LinkTheme = { solid: SEMANTIC.primary.main, soft: TINT.cyan.bg };
export const LINK_THEMES: Readonly<Record<string, LinkTheme>> = {
  primary: PRIMARY_THEME,
  indigo: PRIMARY_THEME,
  cyan: PRIMARY_THEME,
  emerald: { solid: SEMANTIC.success.main, soft: TINT.green.bg },
  amber: { solid: SEMANTIC.secondary.main, soft: TINT.amber.bg },
  rose: { solid: SEMANTIC.danger.main, soft: TINT.red.bg },
  slate: { solid: SEMANTIC.neutral.main, soft: SURFACE.bgAlt },
};

const MUTED_TEXT = SURFACE.textMuted;
const CHEVRON_COLOR = SURFACE.divider;
const DIVIDER_COLOR = SURFACE.dividerMuted;

function resolveTheme(theme: string | undefined): LinkTheme {
  return LINK_THEMES[theme ?? ""] ?? PRIMARY_THEME;
}

/** `value`, or `fallback` when it is absent or empty. */
function textOr(value: string | undefined, fallback: string): string {
  return value === undefined || value === "" ? fallback : value;
}

function buildMenuRow({ icon, title, subtitle, url, theme }: LinkMenuItem): FlexNode {
  const t = resolveTheme(theme);
  const textContents: FlexNode[] = [{ type: "text", text: title, weight: "bold", size: "sm" }];
  if (textOr(subtitle, "") !== "") {
    textContents.push({
      type: "text",
      text: subtitle,
      size: "xs",
      color: MUTED_TEXT,
      margin: "xs",
    });
  }

  return {
    type: "box",
    layout: "horizontal",
    paddingAll: "md",
    spacing: "md",
    action: { type: "uri", label: title, uri: url },
    contents: [
      {
        type: "box",
        layout: "vertical",
        width: "36px",
        height: "36px",
        backgroundColor: t.soft,
        cornerRadius: "8px",
        justifyContent: "center",
        contents: [
          {
            type: "text",
            text: icon,
            align: "center",
            color: t.solid,
            size: "lg",
          },
        ],
      },
      {
        type: "box",
        layout: "vertical",
        flex: 1,
        justifyContent: "center",
        contents: textContents,
      },
      {
        type: "text",
        text: "›",
        color: CHEVRON_COLOR,
        size: "xl",
        flex: 0,
        gravity: "center",
      },
    ],
  };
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

/**
 * 產出整合式連結目錄 bubble（單一 bubble，條列多個連結）。
 */
export function genLinkMenu({ title, subtitle, headerColor, items }: LinkMenu): FlexBubble {
  const headerContents: FlexNode[] = [
    { type: "text", text: title, color: PALETTE.white, weight: "bold", size: "md" },
  ];
  if (textOr(subtitle, "") !== "") {
    headerContents.push({
      type: "text",
      text: subtitle,
      color: "#FFFFFFE6",
      size: "xs",
      margin: "xs",
    });
  }

  const bodyContents: FlexNode[] = [];
  items.forEach((item, idx) => {
    if (idx > 0) {
      bodyContents.push({ type: "separator", color: DIVIDER_COLOR });
    }
    bodyContents.push(buildMenuRow(item));
  });

  return {
    type: "bubble",
    size: "kilo",
    header: {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      backgroundColor: textOr(headerColor, PRIMARY_THEME.solid),
      contents: headerContents,
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "none",
      spacing: "none",
      contents: bodyContents,
    },
  };
}

/**
 * 產出單一動作卡（micro bubble，頂條 + icon + 標題 + 副標 + CTA）。
 */
export function genActionBubble({
  icon,
  title,
  subtitle,
  url,
  theme,
  cta,
}: ActionCard): FlexBubble {
  const t = resolveTheme(theme);
  const label = textOr(cta, "前往");

  const inner: FlexNode[] = [
    {
      type: "box",
      layout: "vertical",
      width: "44px",
      height: "44px",
      backgroundColor: t.soft,
      cornerRadius: "12px",
      justifyContent: "center",
      contents: [
        {
          type: "text",
          text: icon,
          align: "center",
          color: t.solid,
          size: "xl",
        },
      ],
    },
    {
      type: "text",
      text: title,
      weight: "bold",
      size: "sm",
      align: "center",
      margin: "md",
    },
  ];

  if (textOr(subtitle, "") !== "") {
    inner.push({
      type: "text",
      text: subtitle,
      size: "xs",
      color: MUTED_TEXT,
      align: "center",
      wrap: true,
      margin: "xs",
    });
  }

  inner.push({
    type: "box",
    layout: "vertical",
    backgroundColor: t.solid,
    cornerRadius: "8px",
    height: "44px",
    justifyContent: "center",
    margin: "md",
    action: { type: "uri", label: label.slice(0, 20), uri: url },
    contents: [
      {
        type: "text",
        text: label,
        color: PALETTE.white,
        align: "center",
        size: "sm",
        weight: "bold",
      },
    ],
  });

  return {
    type: "bubble",
    size: "micro",
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "none",
      action: { type: "uri", label: title, uri: url },
      contents: [
        {
          type: "box",
          layout: "vertical",
          height: "6px",
          backgroundColor: t.solid,
          contents: [{ type: "filler" }],
        },
        {
          type: "box",
          layout: "vertical",
          paddingAll: "lg",
          alignItems: "center",
          contents: inner,
        },
      ],
    },
  };
}

/**
 * Generates a rule bubble.
 */
export function generateRuleBubble(rules: string[], title = ""): FlexBubble {
  const ruleBoxes = rules.map(rule => generateRuleTextBox(rule));
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: textOr(title, "系統說明"),
            },
            {
              type: "box",
              layout: "vertical",
              contents: ruleBoxes,
              spacing: "lg",
              paddingTop: "md",
            },
          ],
        },
      ],
    },
  };
}

function generateRuleTextBox(rule: string): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: "-",
        size: "sm",
        flex: 1,
        align: "center",
      },
      {
        type: "text",
        text: rule,
        wrap: true,
        size: "sm",
        flex: 10,
      },
    ],
  };
}
