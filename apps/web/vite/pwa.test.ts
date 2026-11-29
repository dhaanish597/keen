// calm-accessibility 3.2 R10.4: Latin fonts precached, Devanagari and Tamil fonts cached at runtime, API never cached.
import { describe, expect, it } from "vitest";
import { FONTS } from "../../../scripts/lib/fonts.mjs";
import { SCRIPT_FONT_PATTERN, manifest, manifestIcons, workbox } from "./pwa.ts";
describe("service worker caching of fonts", () => {
  const latin = FONTS.filter((f) => ["atkinsonnext", "atkinsonmono", "imfellenglishsc"].includes(f.id));
  const script = FONTS.filter((f) => !latin.includes(f));
  it("precaches every Latin font and no script font", () => {
    const globs = workbox.globPatterns ?? [];
    for (const font of latin) expect(globs).toContain(`fonts/${font.dir}/*.woff2`);
    for (const font of script) expect(globs.some((g) => g.includes(font.dir))).toBe(false);
  });
  it("caches each script font on first use, cache first", () => {
    for (const font of script) expect(SCRIPT_FONT_PATTERN.test(`/fonts/${font.dir}/${font.file}`), font.dir).toBe(true);
    for (const font of latin) expect(SCRIPT_FONT_PATTERN.test(`/fonts/${font.dir}/${font.file}`), font.dir).toBe(false);
    const rule = workbox.runtimeCaching?.[0];
    expect(rule?.handler).toBe("CacheFirst");
  });
  it("still never answers /api or /ws from the service worker", () => {
    expect(workbox.navigateFallbackDenylist?.map(String)).toEqual([String(/^\/api\//), String(/^\/ws\//)]);
  });
});

describe("web app manifest", () => {
  it("is one same-origin portrait app with an id, scope, language, direction and category", () => {
    expect(manifest).toMatchObject({
      id: "/", scope: "/", start_url: "/", lang: "en-IN", dir: "ltr", orientation: "portrait",
      display: "standalone", categories: ["utilities"], name: "Keen", short_name: "Keen",
    });
  });
  it("describes the product without claiming certainty and has no screenshots", () => {
    expect(manifest.description).toMatch(/telephone operator/);
    expect(manifest.description).not.toMatch(/!|guarantee|protect(s|ed)? you/i);
    expect(manifest).not.toHaveProperty("screenshots");
  });
  it("keeps the bright theme and background colours and every icon", () => {
    expect(manifest.theme_color).toBe("#FFF8E7");
    expect(manifest.background_color).toBe("#FFF8E7");
    expect(manifest.icons).toEqual([...manifestIcons]);
    expect(manifestIcons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });
});
