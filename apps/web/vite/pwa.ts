// PWA options kept out of vite.config.ts so a test can read them (calm-accessibility 3.2, 4.1).
import type { ManifestOptions, VitePWAOptions } from "vite-plugin-pwa";
/** One SVG source (apps/web/icons/keen.svg) rasterised by scripts/make-icons.mjs; the maskable one has its art inside the 80% circle. */
export const manifestIcons = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
] as const;
/** The web app manifest. Same origin, portrait phone, bright cream splash; no screenshots (they need real captures). */
export const manifest: Partial<ManifestOptions> = {
  id: "/",
  name: "Keen",
  short_name: "Keen",
  description: "Keen brings back the telephone operator for scam calls. It listens beside a call on speaker and warns you and your family.",
  lang: "en-IN",
  dir: "ltr",
  scope: "/",
  start_url: "/",
  display: "standalone",
  orientation: "portrait",
  categories: ["utilities"],
  theme_color: "#FFF8E7",
  background_color: "#FFF8E7",
  icons: [...manifestIcons],
};
/** Latin fonts are in every page, so they are precached; Devanagari and Tamil fonts are cached on first use. */
export const LATIN_FONT_GLOBS = ["fonts/atkinson-hyperlegible-next/*.woff2", "fonts/atkinson-hyperlegible-mono/*.woff2", "fonts/im-fell-english-sc/*.woff2"] as const;
export const SCRIPT_FONT_PATTERN = /^\/fonts\/(?:noto-sans-devanagari|tiro-devanagari-hindi|noto-sans-tamil|tiro-tamil)\//;
export const SCRIPT_FONT_CACHE = "keen-script-fonts";
export const workbox: NonNullable<VitePWAOptions["workbox"]> = {
  globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest}", ...LATIN_FONT_GLOBS],
  // Never answer API or WebSocket routes from the service worker.
  navigateFallbackDenylist: [/^\/api\//, /^\/ws\//],
  runtimeCaching: [
    {
      urlPattern: ({ url }: { url: URL }) => SCRIPT_FONT_PATTERN.test(url.pathname),
      handler: "CacheFirst",
      options: { cacheName: SCRIPT_FONT_CACHE, expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [200] } },
    },
  ],
};
