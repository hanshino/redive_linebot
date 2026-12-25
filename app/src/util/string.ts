export const isLineUserId = (userId: unknown): userId is string =>
  typeof userId === "string" && /^U[a-f0-9]{32}$/.test(userId);

/** 開頭一定是指令，用於移除開頭的指令字串，字串格式必須要以空格間隔 */
export const removeOrder = (text: string): string => {
  const [order = ""] = text.split(/\s/g);
  return text.replace(order, "").trim();
};
