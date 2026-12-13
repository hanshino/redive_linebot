import { Link } from "react-router";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import useLiff from "@/context/useLiff";

// 權限不足：明講原因；未登入多給登入鍵（登入後可能就有權限）。
export default function AccessDenied({ title }: { title: string }) {
  const { loggedIn, login } = useLiff();
  return (
    <div className="flex justify-center py-10">
      <div
        role="alert"
        className="grid w-full max-w-sm justify-items-center gap-3 rounded-[20px] border-2 border-caramel bg-card p-8 text-center"
      >
        <LockIcon className="size-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-xl font-bold">{title}</h1>
        {!loggedIn && <p className="text-sm text-muted-foreground">請先登入。</p>}
        <div className="mt-2 grid w-full gap-2">
          {!loggedIn && <Button onClick={login}>登入</Button>}
          <Button variant="ghost" asChild>
            <Link to="/">回到首頁</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
