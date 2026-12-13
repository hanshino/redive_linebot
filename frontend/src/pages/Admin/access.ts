import useLiff from "@/context/useLiff";

// 後端的權限：/api/admin/* 整段要 5 級，卡池、轉蛋活動、全群指令的寫入要 9 級
// （app/src/router/api.js）。訊息實況走 socket，只要是管理員就能看。
export const WRITE_LEVEL = {
  pool: 9,
  banner: 9,
  shop: 5,
  globalOrder: 9,
  coupons: 5,
  worldboss: 5,
} as const;

export type AdminArea = keyof typeof WRITE_LEVEL;

export const READ_LEVEL = 5;

export default function useAdminAccess() {
  const { profile } = useLiff();
  const raw = Number(profile?.privilege);
  const level = Number.isInteger(raw) ? raw : 0;
  return {
    level,
    canRead: level >= READ_LEVEL,
    canWrite: (area: AdminArea) => level >= WRITE_LEVEL[area],
  };
}
