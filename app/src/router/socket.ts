import { socketSetProfile, socketVerifyAdmin } from "../middleware/validation";
import { io } from "../util/connection";
import { DefaultLogger } from "../util/Logger";

let onlineCounter = 0;

io.of("/admin/messages")
  .use((socket, next) => {
    void socketSetProfile(socket, next);
  })
  .use((socket, next) => {
    void socketVerifyAdmin(socket, next);
  })
  .on("connection", () => {
    DefaultLogger.info("進入管理頁面");
  });

io.on("connection", socket => {
  onlineCounter++;
  DefaultLogger.info(`線上人數：${String(onlineCounter)}`);

  socket.on("disconnect", () => {
    onlineCounter--;
    DefaultLogger.info(`線上人數：${String(onlineCounter)}`);
  });
});
