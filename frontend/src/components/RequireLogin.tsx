import { Outlet } from "react-router";
import useLiff from "@/context/useLiff";
import AccessDenied from "./AccessDenied";

// 個人頁的 guard：沒登入就請他登入。後端每個端點仍各自驗證。
export default function RequireLogin() {
  const { loggedIn } = useLiff();
  if (!loggedIn) return <AccessDenied title="登入後就能看到" />;
  return <Outlet />;
}
