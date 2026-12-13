import { Outlet } from "react-router";
import useLiff from "@/context/useLiff";
import AccessDenied from "./AccessDenied";

// 僅本人（/api/me 的 canManageSponsorship === true）。導覽用 guard，後端仍各自驗證。
export default function RequireSponsorshipOwner() {
  const { loggedIn, profile } = useLiff();
  if (!loggedIn || profile?.canManageSponsorship !== true)
    return <AccessDenied title="僅限擁有者" />;
  return <Outlet />;
}
