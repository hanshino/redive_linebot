import type { FlexBubble } from "../../common";
import { OVERLAY, PALETTE, SEMANTIC } from "../../common/theme";

/** The group summary and member count LINE reported; empty when the lookup returned nothing. */
export interface GroupSummary {
  groupId?: string;
  groupName?: string;
  pictureUrl?: string;
  count?: number;
}

/** The feature switches of a group: "Y" is on, anything else is off. */
export interface GroupSwitches {
  Gacha?: string;
  Battle?: string;
  WorldBossAttack?: string;
  GlobalOrder?: string;
  CustomerOrder?: string;
  PrincessCharacter?: string;
  PrincessInformation?: string;
}

export function generateGroupStatusBubble({
  groupId,
  group: { groupName, count, pictureUrl },
  liffUri,
}: {
  groupId: string;
  group: GroupSummary;
  liffUri: string;
}): FlexBubble {
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "image",
          url: "https://i.imgur.com/iCKr44R.jpg",
          size: "full",
          aspectMode: "cover",
          gravity: "top",
          aspectRatio: "3:4",
        },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "image",
                      url: pictureUrl,
                      size: "full",
                    },
                  ],
                  cornerRadius: "100px",
                  width: "72px",
                  height: "72px",
                  flex: 4,
                },
                {
                  type: "filler",
                  flex: 1,
                },
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      contents: [
                        {
                          type: "span",
                          text: "名稱",
                          color: PALETTE.white,
                        },
                        {
                          type: "span",
                          text: " ",
                        },
                        {
                          type: "span",
                          text: groupName,
                          color: PALETTE.cyan400,
                          weight: "bold",
                        },
                      ],
                      wrap: true,
                    },
                    {
                      type: "text",
                      contents: [
                        {
                          type: "span",
                          text: "人數",
                          color: PALETTE.white,
                        },
                        {
                          type: "span",
                          text: " ",
                        },
                        {
                          type: "span",
                          text: count === undefined || count === 0 ? "?" : String(count),
                          color: PALETTE.cyan400,
                          weight: "bold",
                        },
                      ],
                    },
                  ],
                  flex: 6,
                  paddingTop: "10px",
                },
              ],
              paddingAll: "10px",
            },
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      text: "🏠布丁首頁",
                      color: PALETTE.white,
                      align: "center",
                    },
                  ],
                  borderWidth: "3px",
                  borderColor: PALETTE.white,
                  cornerRadius: "5px",
                  paddingAll: "10px",
                  action: {
                    type: "uri",
                    uri: liffUri,
                  },
                },
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      text: "🥁說話排行",
                      color: PALETTE.white,
                      align: "center",
                    },
                  ],
                  borderWidth: "3px",
                  borderColor: PALETTE.white,
                  cornerRadius: "5px",
                  paddingAll: "10px",
                  action: {
                    type: "uri",
                    uri: `${liffUri}/group/${groupId}/record`,
                  },
                },
              ],
              spacing: "md",
            },
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      text: "📜戰隊簽到",
                      color: PALETTE.white,
                      align: "center",
                    },
                  ],
                  borderWidth: "3px",
                  borderColor: PALETTE.white,
                  cornerRadius: "5px",
                  paddingAll: "10px",
                  action: {
                    type: "uri",
                    uri: `${liffUri}/group/${groupId}/battle`,
                  },
                },
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      text: "📝自訂指令",
                      color: PALETTE.white,
                      align: "center",
                    },
                  ],
                  borderWidth: "3px",
                  borderColor: PALETTE.white,
                  cornerRadius: "5px",
                  paddingAll: "10px",
                  action: {
                    type: "uri",
                    uri: `${liffUri}/source/${groupId}/customer/orders`,
                  },
                },
              ],
              spacing: "md",
            },
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "box",
                  layout: "vertical",
                  contents: [
                    {
                      type: "text",
                      text: "🔧設定",
                      color: PALETTE.white,
                      align: "center",
                    },
                  ],
                  borderWidth: "3px",
                  borderColor: PALETTE.white,
                  cornerRadius: "5px",
                  paddingAll: "10px",
                  action: {
                    type: "uri",
                    uri: `${liffUri}/group/${groupId}/config`,
                  },
                },
              ],
            },
          ],
          backgroundColor: OVERLAY.scrimNeutral,
          paddingAll: "10px",
          position: "absolute",
          offsetEnd: "0px",
          offsetStart: "0px",
          offsetBottom: "0px",
          spacing: "lg",
        },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: "群組管理",
              size: "xs",
              color: PALETTE.white,
            },
          ],
          position: "absolute",
          offsetTop: "18px",
          offsetEnd: "10px",
          cornerRadius: "20px",
          backgroundColor: SEMANTIC.primary.main,
          paddingAll: "5px",
        },
      ],
      paddingAll: "0px",
    },
  };
}

function switchIcon(value: string | undefined): string {
  return value === "Y" ? "✔" : "❌";
}

export function generateGroupConfigText(group: GroupSummary, switches: GroupSwitches): string {
  return [
    `ID:${String(group.groupId)}`,
    `群組名字:${String(group.groupName)}`,
    `群組人數:${String(group.count)}`,
    `轉蛋功能:${switchIcon(switches.Gacha)}`,
    `戰隊功能:${switchIcon(switches.Battle)}`,
    `世界王攻擊:${switchIcon(switches.WorldBossAttack)}`,
    `公主指令:${switchIcon(switches.GlobalOrder)}`,
    `自訂指令:${switchIcon(switches.CustomerOrder)}`,
    `公主查詢:${switchIcon(switches.PrincessCharacter)}`,
    `公主資訊:${switchIcon(switches.PrincessInformation)}`,
  ].join("\n");
}
