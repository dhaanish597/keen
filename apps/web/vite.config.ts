/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { pendingStrip } from "./vite/pending-strip.ts";

const WORKER_DEV_URL = "http://localhost:8787";

export default defineConfig({
  plugins: [
    pendingStrip(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // An external /registerSW.js, never an inline script (CSP, ops-hardening 1.1).
      injectRegister: "script",
      manifest: {
        name: "Keen",
        short_name: "Keen",
        description: "An operator on the line for scam calls.",
        theme_color: "#0E0C0A",
        background_color: "#0E0C0A",
        display: "standalone",
        start_url: "/",
        icons: [],
      },
      workbox: {
        // Never answer API or WebSocket routes from the service worker.
        navigateFallbackDenylist: [/^\/api\//, /^\/ws\//],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": WORKER_DEV_URL,
      "/ws": { target: WORKER_DEV_URL, ws: true },
    },
  },
  test: {
    environment: "jsdom",
    // Property tests (fast-check) run hundreds of cases; parallel package runs need headroom.
    testTimeout: 30_000,
  },
});
