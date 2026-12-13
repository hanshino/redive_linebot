// 訊息實況用的極簡 Socket.IO 客戶端（v4 協定，只走 WebSocket、只收事件）。
// v2 前端沒有裝 socket.io-client；這頁只需要「連上 namespace、收 event、回 ping」，
// 不值得為它多一個依賴。協定：https://socket.io/docs/v4/socket-io-protocol/
//
// Engine.IO 封包第一個字元是類型：0 open、2 ping、3 pong、4 message。
// message 裡面再一個 Socket.IO 類型：0 CONNECT、1 DISCONNECT、2 EVENT、4 CONNECT_ERROR。

export type LiveStatus = "connecting" | "connected" | "reconnecting" | "denied";

export function connectNamespace(
  nsp: string,
  onEvent: (name: string, data: unknown) => void,
  onStatus: (s: LiveStatus) => void
) {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const prefix = `${nsp},`;

  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    // 認證靠同源的 HttpOnly session cookie，瀏覽器握手時自己帶上
    const sock = new WebSocket(`${proto}://${location.host}/socket.io/?EIO=4&transport=websocket`);
    ws = sock;

    sock.onmessage = ({ data }) => {
      if (typeof data !== "string") return;
      const kind = data[0];
      if (kind === "0") sock.send(`40${prefix}`);
      else if (kind === "2") sock.send("3");
      else if (kind === "4") {
        const type = data[1];
        const rest = data.slice(2);
        if (!rest.startsWith(prefix)) return;
        const payload = rest.slice(prefix.length);
        if (type === "0") {
          retry = 0;
          onStatus("connected");
        } else if (type === "2") {
          try {
            // 有 ack id 時 JSON 前面會先接一串數字
            const [name, arg] = JSON.parse(payload.replace(/^\d+/, "")) as [string, unknown];
            onEvent(name, arg);
          } catch {
            // 壞掉的封包直接略過
          }
        } else if (type === "4") {
          let message = "";
          try {
            message = (JSON.parse(payload) as { message?: string }).message ?? "";
          } catch {
            // 沒有內容就當暫時性錯誤
          }
          // 身分不對就別再重連；其他（例如 Redis 暫時掛掉）照常退避重試
          if (message === "Authentication error") {
            stopped = true;
            onStatus("denied");
          }
          sock.close();
        } else if (type === "1") sock.close();
      }
    };

    sock.onclose = () => {
      if (stopped) return;
      onStatus("reconnecting");
      timer = setTimeout(open, Math.min(1000 * 2 ** retry, 15000));
      retry += 1;
    };
  };

  onStatus("connecting");
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
  };
}
