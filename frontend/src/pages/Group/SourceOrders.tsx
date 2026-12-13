import { useEffect } from "react";
import { Navigate, useLocation, useParams } from "react-router";
import AccessDenied from "@/components/AccessDenied";
import useLiff from "@/context/useLiff";
import Orders from "./Orders";

// /source/:sourceId/customer/orders：群組（C…）的指令是群組頁的分頁；
// 1 對 1 聊天（U…）的指令只有本人看得到，留在這裡。聊天室（R…）網頁上不支援。
export default function SourceOrders() {
  const { sourceId = "" } = useParams();
  const { search } = useLocation();
  const { loggedIn, profile } = useLiff();

  useEffect(() => {
    document.title = "自訂指令";
  }, []);

  if (sourceId.startsWith("C"))
    return <Navigate to={`/group/${sourceId}/orders${search}`} replace />;
  if (!loggedIn) return <AccessDenied title="登入後就能管理自訂指令" />;
  if (sourceId.startsWith("R"))
    return <AccessDenied title="聊天室的指令請在聊天室裡用 #新增指令 管理" />;
  if (sourceId !== profile?.userId) return <AccessDenied title="這不是你的指令表" />;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <h1 className="font-heading text-2xl font-black">我的自訂指令</h1>
      <Orders sourceId={sourceId} canEdit />
    </div>
  );
}
