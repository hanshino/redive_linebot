import type { IconName } from "../../util/flexIcon";
import { card, divider, label, note, panel, row } from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../common";

export interface FinishMember {
  displayName: string;
  isSignin: boolean;
  createDTM?: Date;
}

const pad = (value: number): string => String(value).padStart(2, "0");

/** 完成出刀列表：已簽到與未簽到各一張卡 */
export function generateFinishList(members: readonly FinishMember[]): {
  altText: string;
  contents: { type: "carousel"; contents: FlexBubble[] };
} {
  const signed = members.filter(({ isSignin }) => isSignin);
  const notSigned = members.filter(({ isSignin }) => !isSignin);

  return {
    altText: `出刀簽到表：${String(signed.length)} 人已簽到，${String(notSigned.length)} 人未簽到`,
    contents: {
      type: "carousel",
      contents: [
        genListBubble("trophy", "成功人士", signed, "還沒有人出完三刀"),
        genListBubble("gamepad-2", "出刀機器", notSigned, "全員出刀完畢！"),
      ],
    },
  };
}

function genListBubble(
  icon: IconName,
  title: string,
  members: readonly FinishMember[],
  emptyText: string
): FlexBubble {
  const rows = members.flatMap((member, index) =>
    index === 0 ? [memberRow(member)] : [divider(), memberRow(member)]
  );
  return card({
    icon,
    title,
    aside: `${String(members.length)} 位`,
    body: [panel(rows.length > 0 ? rows : [note(emptyText, { align: "center" })])],
  });
}

function memberRow({ displayName, createDTM }: FinishMember): FlexNode {
  if (!createDTM) return label(displayName);
  const time = `${pad(createDTM.getMonth() + 1)}/${pad(createDTM.getDate())} ${pad(createDTM.getHours())}:${pad(createDTM.getMinutes())}`;
  return row(
    [label(displayName, { flex: 1 }), note(time, { flex: 0, wrap: false, gravity: "center" })],
    {
      spacing: "md",
    }
  );
}
