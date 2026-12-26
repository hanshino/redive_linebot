import { flexAsset } from "../../util/flexAsset";
import { card, openUri, row, secondaryButton } from "../../util/flexKit";
import type { FlexBubble } from "../common";

export function generateManagePlaceBubble(liffUri: string): FlexBubble {
  return card({
    size: "kilo",
    title: "管理員頁面",
    body: [{ type: "image", url: flexAsset("miyakoCarry.png"), size: "120px", aspectRatio: "1:1" }],
    actions: [
      row(
        [
          secondaryButton("指令管理", openUri("指令管理", `${liffUri}/admin/global-order`)),
          secondaryButton("卡池管理", openUri("卡池管理", `${liffUri}/admin/gacha-pool`)),
        ],
        { spacing: "sm" }
      ),
    ],
  });
}
