import type { FlexBubble, FlexNode } from ".";
import { PALETTE, SEMANTIC, SURFACE } from "./theme";

interface BrandLink {
  color: string;
  uri: string;
}

export interface WelcomeCard {
  availableFunds: number;
  serverFunds: number;
  homeUri: string;
  manualUri: string;
  github: BrandLink;
  bahamut: BrandLink;
}

export function generateWelcomeBubble({
  availableFunds,
  serverFunds,
  homeUri,
  manualUri,
  github,
  bahamut,
}: WelcomeCard): FlexBubble {
  const progress =
    availableFunds !== 0 && serverFunds !== 0
      ? Math.round((availableFunds / serverFunds) * 100)
      : 0;
  return {
    type: "bubble",
    hero: {
      type: "image",
      url: "https://i.imgur.com/SW3GwIA.png",
      aspectRatio: "16:10",
      size: "full",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "text",
                  text: "伺服器資金",
                  size: "sm",
                  align: "center",
                  flex: 4,
                },
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "box",
                      layout: "vertical",
                      contents: [],
                      backgroundColor: SEMANTIC.success.main,
                      height: "100%",
                      width: `${String(progress)}%`,
                    },
                  ],
                  backgroundColor: SURFACE.bgMuted,
                  cornerRadius: "lg",
                  height: "10px",
                  flex: 8,
                },
              ],
              alignItems: "center",
            },
            {
              type: "text",
              align: "end",
              contents: [
                {
                  type: "span",
                  text: String(availableFunds),
                },
                {
                  type: "span",
                  text: " / ",
                },
                {
                  type: "span",
                  text: String(serverFunds),
                },
              ],
              size: "xs",
              color: SURFACE.textMuted,
            },
          ],
        },
        genRowButtons([
          genLinkButton("首頁", SEMANTIC.primary.main, homeUri),
          genLinkButton("使用手冊", SEMANTIC.primary.main, manualUri),
        ]),
        genRowButtons([
          genLinkButton("GitHub", github.color, github.uri),
          genLinkButton("巴哈姆特", bahamut.color, bahamut.uri),
        ]),
      ],
      spacing: "sm",
    },
  };
}

function genRowButtons(buttons: FlexNode[]): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: buttons,
    spacing: "md",
    margin: "md",
  };
}

function genLinkButton(text: string, color: string, link: string): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text,
        align: "center",
        weight: "bold",
        color: PALETTE.white,
        size: "sm",
        gravity: "center",
      },
    ],
    paddingAll: "lg",
    cornerRadius: "xl",
    backgroundColor: color,
    action: {
      type: "uri",
      uri: link,
    },
  };
}
