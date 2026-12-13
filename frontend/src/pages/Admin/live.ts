import { io } from "socket.io-client";

// 訊息實況：連上 Socket.IO namespace、轉發事件。認證靠同源的 HttpOnly session cookie
// （app/src/middleware/validation.js 的 socket 驗證），握手時瀏覽器自己帶上。

export type LiveStatus = "connecting" | "connected" | "reconnecting" | "denied";

export function connectNamespace(
  nsp: string,
  onEvent: (name: string, data: unknown) => void,
  onStatus: (s: LiveStatus) => void
) {
  const socket = io(nsp, { transports: ["websocket"], withCredentials: true });
  onStatus("connecting");
  socket.on("connect", () => onStatus("connected"));
  socket.on("disconnect", () => onStatus("reconnecting"));
  socket.on("connect_error", err => {
    // 身分不對就別再重連；其他錯誤（例如 Redis 暫時掛掉）交給內建的退避重連
    if (err.message === "Authentication error") {
      socket.disconnect();
      onStatus("denied");
    } else onStatus("reconnecting");
  });
  socket.onAny((name: string, data: unknown) => onEvent(name, data));
  return () => {
    socket.disconnect();
  };
}
