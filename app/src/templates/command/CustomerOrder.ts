import {
  card,
  chip,
  column,
  divider,
  heading,
  keyValue,
  label,
  panel,
  row,
  steps,
} from "../../util/flexKit";
import { genEntryCard, type FlexBubble, type FlexNode } from "../common";
import { CHERRY, PAPER } from "../common/theme";

/** One reply of a command that can be deleted. */
export interface DeletableReply {
  orderKey: string;
  cusOrder: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  reply: string;
}

interface Manual {
  title: string;
  syntax: string;
  parts: readonly (readonly [string, string])[];
  rules: readonly string[];
}

function manualCard({ title, syntax, parts, rules }: Manual): FlexBubble {
  return card({
    title,
    body: [
      panel([
        heading(syntax, "paper", { size: "md", align: "center" }),
        divider(),
        ...parts.map(([name, meaning]) => keyValue(name, meaning)),
      ]),
      steps(rules),
    ],
  });
}

/** 新增指令的教學 */
export function generateInsertManual(): FlexBubble {
  return manualCard({
    title: "新增指令教學",
    syntax: "#新增指令 A B",
    parts: [
      ["A", "觸發的關鍵字"],
      ["B", "要回應的訊息"],
    ],
    rules: [
      "指令只在這個群組有效，其他群組看不到",
      "重複新增同一個指令，會隨機抽一則回覆",
      "和布丁功能同名時，以布丁功能優先",
      "回應可以是文字或圖片網址，圖片需以 https:// 開頭，支援 jpg、jpeg、png",
    ],
  });
}

/** 移除指令的教學 */
export function generateDeleteManual(): FlexBubble {
  return manualCard({
    title: "移除指令教學",
    syntax: "#移除指令 A",
    parts: [["A", "要移除的關鍵字"]],
    rules: ["刪除後會暫存 3 天", "暫存期間可以用 #指令列表 恢復"],
  });
}

/** 同名的指令各一列，附刪除按鈕 */
export function generateDeleteOptions(replies: readonly DeletableReply[]): FlexBubble {
  const orders = Map.groupBy(replies, ({ orderKey }) => orderKey);
  const rows = [...orders].flatMap(([orderKey, [first, ...others]]) =>
    first ? [deleteRow(orderKey, first, others)] : []
  );
  return card({ title: "選擇要刪除的指令", body: rows });
}

function deleteRow(
  orderKey: string,
  first: DeletableReply,
  others: readonly DeletableReply[]
): FlexNode {
  const summary = [first, ...others].map(({ reply }) => reply.slice(0, 10)).join(",");
  const kind = first.touchType === "2" ? "關鍵字" : "全符合";
  return panel([
    row(
      [
        column([label(summary.slice(0, 20)), row([chip(kind, PAPER.inset, PAPER.textMuted)])], {
          flex: 1,
          spacing: "xs",
        }),
        column([heading("刪除", "paper", { color: CHERRY.main, align: "center" })], {
          flex: 0,
          width: "64px",
          height: "44px",
          justifyContent: "center",
          action: {
            type: "message",
            label: "刪除",
            text: `#刪除指令 ${first.cusOrder} ${orderKey}`,
          },
        }),
      ],
      { spacing: "md", alignItems: "center" }
    ),
  ]);
}

/** @param uri 自訂指令管理頁 */
export function generateOrderManager(uri: string): FlexBubble {
  return genEntryCard({
    art: "manual.png",
    title: "自訂指令",
    subtitle: "查看、修改或恢復這裡的自訂指令",
    cta: "管理指令",
    url: uri,
  });
}
