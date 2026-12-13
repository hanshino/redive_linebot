import { useSyncExternalStore } from "react";

// 深淺色：使用者選過就記住，沒選過跟系統。html 上的 .dark 是 Tailwind 的 dark variant。
const KEY = "color-mode";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function current(): "light" | "dark" {
  const saved = localStorage.getItem(KEY);
  if (saved === "light" || saved === "dark") return saved;
  return media.matches ? "dark" : "light";
}

function apply() {
  document.documentElement.classList.toggle("dark", current() === "dark");
  listeners.forEach(l => l());
}

media.addEventListener("change", apply);
apply();

export function toggleColorMode() {
  localStorage.setItem(KEY, current() === "dark" ? "light" : "dark");
  apply();
}

export function useColorMode() {
  return useSyncExternalStore(l => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, current);
}
