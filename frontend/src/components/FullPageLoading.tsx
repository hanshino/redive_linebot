// 進站時 LIFF 初始化中的全頁等待：卡士達底＋一顆會蓋下去的章。
export default function FullPageLoading() {
  return (
    <div role="status" className="grid min-h-dvh place-items-center bg-background">
      <span className="sr-only">載入中</span>
      <span
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-full border-[3px] border-cherry font-heading text-2xl font-black text-cherry motion-safe:animate-pulse"
      >
        布
      </span>
    </div>
  );
}
