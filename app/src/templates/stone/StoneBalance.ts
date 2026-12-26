import { card, label, openUri, primaryButton, withStone } from "../../util/flexKit";
import type { FlexBubble } from "../common";
import { REWARD } from "../common/theme";

/** The player's 餘額, with the way to their 帳本. */
export function build({ balance, liffUri }: { balance: number; liffUri: string }): FlexBubble {
  return card({
    size: "kilo",
    title: "我的女神石",
    body: [
      withStone(
        label(balance.toLocaleString("en-US"), {
          size: "xxl",
          weight: "bold",
          color: REWARD.ink,
          flex: 0,
          adjustMode: "shrink-to-fit",
        }),
        { justifyContent: "center", spacing: "sm" },
        "xxl"
      ),
    ],
    actions: [primaryButton("看帳本", openUri("看帳本", liffUri))],
  });
}
