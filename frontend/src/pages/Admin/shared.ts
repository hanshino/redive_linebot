// 後台共用的樣式字串與小工具（跟元件分開放，fast refresh 才不會整頁重載）

/** 表單輸入框：44px 高、2px 淡焦糖框 */
export const fieldCls =
  "h-11 w-full min-w-0 rounded-xl border-2 border-caramel-soft bg-card px-3 text-base transition-colors outline-none placeholder:text-muted-foreground hover:border-caramel/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:bg-muted/60 disabled:text-muted-foreground aria-invalid:border-destructive md:text-sm dark:border-input/60";

/** 文字截斷成一行，供列表預覽 */
export function oneLine(text: string, max = 60) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}
