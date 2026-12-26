import type { IconName } from "../../util/flexIcon";
import {
  avatar,
  awning,
  card,
  column,
  iconImage,
  note,
  openUri,
  panel,
  row,
} from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../common";
import { AWNING, PAPER } from "../common/theme";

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

function tile(icon: IconName, name: string, uri: string): FlexNode {
  return panel(
    [
      iconImage(icon, "26px"),
      { type: "text", text: name, size: "sm", weight: "bold", align: "center", color: PAPER.text },
    ],
    { flex: 1, spacing: "xs", action: openUri(name, uri) }
  );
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
  const members = count === undefined || count === 0 ? "?" : String(count);
  const group = `${liffUri}/group/${groupId}`;
  return card({
    title: awning([
      row(
        [
          avatar(pictureUrl, "48px", AWNING.stripe),
          column(
            [
              {
                type: "text",
                text: groupName === undefined || groupName === "" ? "這個群組" : groupName,
                size: "md",
                weight: "bold",
                color: AWNING.text,
                wrap: true,
              },
              note(`${members} 位成員`, { color: AWNING.text }),
            ],
            { flex: 1 }
          ),
        ],
        { spacing: "md", alignItems: "center" }
      ),
    ]),
    body: [
      row(
        [
          tile("message-circle", "說話排行", `${group}/record`),
          tile("clipboard-check", "戰隊簽到", `${group}/battle`),
        ],
        {
          spacing: "md",
        }
      ),
      row(
        [
          tile("pencil", "自訂指令", `${liffUri}/source/${groupId}/customer/orders`),
          tile("settings", "群組設定", `${group}/config`),
        ],
        { spacing: "md" }
      ),
      row([tile("house", "布丁首頁", liffUri)]),
    ],
  });
}

function switchText(value: string | undefined): string {
  return value === "Y" ? "開" : "關";
}

export function generateGroupConfigText(group: GroupSummary, switches: GroupSwitches): string {
  return [
    `ID:${String(group.groupId)}`,
    `群組名字:${String(group.groupName)}`,
    `群組人數:${String(group.count)}`,
    `轉蛋功能:${switchText(switches.Gacha)}`,
    `戰隊功能:${switchText(switches.Battle)}`,
    `世界王攻擊:${switchText(switches.WorldBossAttack)}`,
    `公主指令:${switchText(switches.GlobalOrder)}`,
    `自訂指令:${switchText(switches.CustomerOrder)}`,
    `公主查詢:${switchText(switches.PrincessCharacter)}`,
    `公主資訊:${switchText(switches.PrincessInformation)}`,
  ].join("\n");
}
