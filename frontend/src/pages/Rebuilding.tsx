import { Link, useLocation } from "react-router";
import { hubs, activeHub } from "@/nav";

// v2 重寫中的頁面：網址保留（Flex 卡與 LIFF 深連結都指向它們），先誠實告知。
export default function Rebuilding() {
  const { pathname } = useLocation();
  const hub = hubs.find(h => h.key === activeHub(pathname)) ?? hubs[0];
  return (
    <div className="mx-auto grid max-w-md justify-items-center gap-3 rounded-[20px] border-2 border-dashed border-caramel bg-slot p-8 text-center">
      <p className="font-heading text-xl font-black">這頁正在重新裝潢</p>
      <p className="text-sm text-muted-foreground">新版布丁屋還在施工，這個功能很快回來。</p>
      <Link
        to={hub.path}
        className="font-heading font-bold text-cherry underline underline-offset-4"
      >
        回到{hub.label}
      </Link>
    </div>
  );
}
