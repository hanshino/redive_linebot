import type { FlexBubble, FlexNode } from "../../common";
import { FEATURE, PALETTE, SEMANTIC, SURFACE } from "../../common/theme";

/** One reply of a command that can be deleted. */
export interface DeletableReply {
  orderKey: string;
  cusOrder: string;
  /** 1: 全符合，2: 關鍵字 */
  touchType: string;
  reply: string;
}

/** 新增指令的教學 */
export function generateInsertManual(): FlexBubble {
  return {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      contents: [{ type: "text", text: "新增指令教學說明", size: "lg", align: "center" }],
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        { type: "text", text: "#新增指令 A B", align: "center" },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "A", flex: 2, align: "center" },
            { type: "text", text: "觸發指令關鍵字", flex: 3 },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "B", flex: 2, align: "center" },
            { type: "text", text: "觸發後回應訊息", flex: 3 },
          ],
        },
        { type: "separator" },
        { type: "text", text: "規則說明", align: "center", size: "lg" },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "1.", size: "xs", flex: 1 },
            {
              type: "text",
              text: "指令會綁定群組，不用擔心大家會看到",
              flex: 9,
              size: "xs",
              wrap: true,
            },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "2.", size: "xs", flex: 1 },
            {
              type: "text",
              text: "新增一樣的指令，將會隨機抽取回覆！",
              flex: 9,
              size: "xs",
              wrap: true,
            },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "3.", size: "xs", flex: 1 },
            {
              type: "text",
              text: "指令與布丁功能重複，優先取布丁功能～",
              flex: 9,
              size: "xs",
              wrap: true,
            },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "4.", size: "xs", flex: 1 },
            {
              type: "text",
              text: "回應訊息可使用照片或文字，照片請附上圖片網址",
              flex: 9,
              wrap: true,
              size: "xs",
            },
          ],
          margin: "lg",
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "5.", size: "xs", flex: 1 },
            {
              type: "text",
              text: "圖片網址需為https://開頭，只接受jpg,jpeg,png圖檔",
              flex: 9,
              wrap: true,
              size: "xs",
            },
          ],
          margin: "lg",
        },
      ],
      spacing: "md",
    },
  };
}

/** 移除指令的教學 */
export function generateDeleteManual(): FlexBubble {
  return {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      contents: [{ type: "text", text: "移除指令教學說明", size: "lg", align: "center" }],
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        { type: "text", text: "#移除指令 A", align: "center" },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "A", flex: 2, align: "center" },
            { type: "text", text: "觸發指令關鍵字", flex: 3 },
          ],
          margin: "lg",
        },
        { type: "separator" },
        {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                { type: "text", text: "1.", flex: 1, gravity: "center", size: "sm" },
                { type: "text", text: "刪除後暫存3天", flex: 9, wrap: true, size: "sm" },
              ],
              margin: "lg",
            },
            {
              type: "box",
              layout: "horizontal",
              contents: [
                { type: "text", text: "2.", flex: 1, gravity: "center", size: "sm" },
                {
                  type: "text",
                  text: "承上，可使用 #指令列表 回復",
                  flex: 9,
                  wrap: true,
                  size: "sm",
                },
              ],
              margin: "lg",
            },
          ],
        },
      ],
      spacing: "md",
    },
  };
}

/** 同名的指令各一列，附刪除按鈕 */
export function generateDeleteOptions(replies: readonly DeletableReply[]): FlexBubble {
  const orders = Map.groupBy(replies, ({ orderKey }) => orderKey);
  return {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        {
          type: "text",
          text: "1",
          contents: [
            { type: "span", text: "關鍵字指令 ", size: "xs", color: SEMANTIC.danger.dark },
            { type: "span", text: "全符合型指令", size: "xs", color: SURFACE.text },
          ],
        },
        {
          type: "box",
          layout: "horizontal",
          contents: [
            { type: "text", text: "回覆", weight: "bold", flex: 5 },
            { type: "text", text: "點擊刪除", weight: "bold", flex: 2 },
          ],
        },
        ...[...orders].flatMap(([orderKey, [first, ...others]]) =>
          first ? [deleteRow(orderKey, first, others)] : []
        ),
      ],
    },
  };
}

function deleteRow(
  orderKey: string,
  first: DeletableReply,
  others: readonly DeletableReply[]
): FlexNode {
  const summary = [first, ...others].map(({ reply }) => reply.slice(0, 10)).join(",");
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: summary.slice(0, 20),
        flex: 4,
        ...(first.touchType === "2" ? { color: SEMANTIC.danger.dark } : {}),
      },
      {
        type: "text",
        text: "刪除",
        action: { type: "message", text: `#刪除指令 ${first.cusOrder} ${orderKey}` },
        flex: 1,
      },
    ],
  };
}

/** @param uri 自訂指令管理頁 */
export function generateOrderManager(uri: string): FlexBubble {
  return {
    type: "bubble",
    size: "nano",
    body: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text: "自訂指令",
          color: PALETTE.white,
          align: "center",
          action: { type: "uri", uri },
        },
      ],
      backgroundColor: FEATURE.customerOrder.main,
    },
  };
}
