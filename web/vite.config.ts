import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// During `vite dev` there are no Vercel serverless functions. Set
// VITE_DEV_API_PROXY to a running `vercel dev` URL (default :3000) to exercise
// the real /api/* functions locally; otherwise the app talks to whatever the
// deployed site serves.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: process.env.VITE_DEV_API_PROXY
      ? { "/api": { target: process.env.VITE_DEV_API_PROXY, changeOrigin: true } }
      : undefined,
  },
});
