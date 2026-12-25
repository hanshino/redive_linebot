/** A node of a LINE Flex message: its fields depend on `type`. */
export interface FlexNode {
  type: string;
  [field: string]: unknown;
}

/** One card: what a Flex message or a carousel holds. */
export interface FlexBubble extends FlexNode {
  type: "bubble";
}
