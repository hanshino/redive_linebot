const matches =
  (pattern: RegExp) =>
  (id: unknown): boolean =>
    typeof id === "string" && pattern.test(id);

export const Line = {
  verifyGroupId: matches(/^C[a-f0-9]{32}$/),
  verifyUserId: matches(/^U[a-f0-9]{32}$/),
  verifyRoomId: matches(/^R[a-f0-9]{32}$/),
};
