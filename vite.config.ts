import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // .env dùng VITE_API_BASE_URL=/api/v1 (cùng origin) → chuyển sang BE local
    proxy: {
      "/api": "http://localhost:5062",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
