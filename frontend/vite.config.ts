import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const bot = { target: "http://localhost:9527", changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: {
    host: true,
    port: 3000,
    allowedHosts: ["host.docker.internal", ".trycloudflare.com"],
    proxy: {
      "/api": bot,
      "/webhooks": bot,
      "/socket.io": { ...bot, ws: true },
      "/bot-assets": bot,
    },
  },
});
