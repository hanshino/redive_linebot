import { useSyncExternalStore } from "react";

const query = window.matchMedia("(min-width: 768px)");

/** md 以上算桌機：抽屜改從右邊出來、選單改下拉 */
export default function useDesktop() {
  return useSyncExternalStore(
    l => {
      query.addEventListener("change", l);
      return () => query.removeEventListener("change", l);
    },
    () => query.matches
  );
}
