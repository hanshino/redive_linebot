import { Outlet } from "react-router";
import useLiff from "@/context/useLiff";
import AccessDenied from "./AccessDenied";

// 導覽用 guard，後端每個端點仍各自驗證。
export default function RequireAdmin() {
  const { loggedIn, isAdmin } = useLiff();
  if (!loggedIn || !isAdmin) return <AccessDenied title="需要管理員權限" />;
  return <Outlet />;
}
