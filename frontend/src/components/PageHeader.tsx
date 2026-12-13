import type { ReactNode } from "react";
import ArtSlot from "@/components/ArtSlot";
import type { ArtName } from "@/art";

interface Props {
  title: string;
  art: ArtName;
  /** 標題下方一行狀態（例如「連續 5 天」） */
  children?: ReactNode;
  actions?: ReactNode;
}

// 個人頁的頁首：插圖徽章＋標題。插圖位尺寸固定，換圖不跳版。
export default function PageHeader({ title, art, children, actions }: Props) {
  return (
    <header className="mb-4 flex items-center gap-3 md:mb-6">
      <ArtSlot name={art} label={false} className="w-16 shrink-0 rounded-2xl md:w-20" />
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-black md:text-3xl">{title}</h1>
        {children && <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>}
      </div>
      {actions}
    </header>
  );
}
