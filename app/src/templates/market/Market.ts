import { card, chip, column, heading, note, panel, primaryButton, row } from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { PAPER, REWARD } from "../common/theme";

export interface TransferOrder {
  sourceName: string;
  targetName: string;
  /** already formatted, "13.5K" */
  amount: string;
  sourceId: string;
  targetId: string;
  transferId: string;
}

function party(role: string, name: string): FlexNode {
  return column(
    [
      note(role, "paper", { align: "center" }),
      // LINE rejects an empty text, and a profile can come back without a name.
      heading(name === "" ? "玩家" : name, "paper", { align: "center", wrap: true }),
    ],
    { flex: 1 }
  );
}

export function generateTransferOrderBubble({
  sourceName,
  targetName,
  amount,
  sourceId,
  targetId,
  transferId,
}: TransferOrder): FlexBubble {
  return card({
    size: "kilo",
    title: "轉帳申請",
    body: [
      row([chip(`💎 ${amount} 女神石`, REWARD.bg, REWARD.ink)], { justifyContent: "center" }),
      panel([
        row(
          [
            party("付款", sourceName),
            { type: "text", text: "➜", color: PAPER.textMuted, flex: 0, gravity: "center" },
            party("收款", targetName),
          ],
          { spacing: "sm", alignItems: "center" }
        ),
      ]),
      note("由付款人按下確定後才會轉出", "paper", { align: "center" }),
    ],
    actions: [
      primaryButton("確定轉帳", {
        type: "postback",
        label: "確定轉帳",
        data: JSON.stringify({ action: "confirmTransfer", sourceId, targetId, transferId }),
      }),
    ],
  });
}
