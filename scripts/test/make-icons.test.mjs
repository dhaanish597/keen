// calm-accessibility 4.1 (R11): the committed icons, the manifest and the page links.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { decodePng, pixelAt, pngSize } from "../lib/png.mjs";
import { ICONS } from "../lib/icons.mjs";
const ROOT = resolve(import.meta.dirname, "../..");
const read = (rel) => readFileSync(join(ROOT, rel));
describe("icon files (R11.1, R11.2)", () => {
  test.each(ICONS.filter((i) => i.file.endsWith(".png")))("$file is a $size px PNG", ({ file, size }) => {
    expect(pngSize(read(`apps/web/public/icons/${file}`))).toEqual({ width: size, height: size });
  });
  test("the SVG source is committed, has no text, and no skull, bat or pumpkin names", () => {
    const svg = read("apps/web/icons/keen.svg").toString("utf8");
    expect(svg).not.toMatch(/<text|<tspan|<image|skull|bat\b|pumpkin/i);
    expect(read("apps/web/public/icons/icon.svg").toString("utf8")).toBe(svg);
  });
  test("a lit lamp is amber and the jack is brass in the PNGs: the art is there, not a blank square", () => {
    const image = decodePng(read("apps/web/public/icons/icon-512.png"));
    const [r, g, b] = pixelAt(image, 256, 170);
    expect([r > 200, g > 140, b < 90]).toEqual([true, true, true]);
  });
});
describe("the maskable icon (R11.1)", () => {
  test("all art stays inside the 80% circle: no pixel unlike the background lies beyond radius 0.4 of the size", () => {
    const image = decodePng(read("apps/web/public/icons/icon-maskable-512.png"));
    const background = pixelAt(image, 2, 2);
    const safe = image.width * 0.4;
    let art = 0;
    for (let y = 0; y < image.height; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        const p = pixelAt(image, x, y);
        const differs = p.slice(0, 3).some((v, i) => Math.abs(v - background[i]) > 24);
        if (!differs) continue;
        art += 1;
        expect(Math.hypot(x + 0.5 - image.width / 2, y + 0.5 - image.height / 2), `art pixel at ${x},${y}`).toBeLessThanOrEqual(safe);
      }
    }
    expect(art).toBeGreaterThan(5000);
  });
  test("the corners are the background, so the OS can crop to any shape", () => {
    const image = decodePng(read("apps/web/public/icons/icon-maskable-512.png"));
    for (const [x, y] of [[0, 0], [511, 0], [0, 511], [511, 511]]) expect(pixelAt(image, x, y).slice(0, 3)).toEqual(pixelAt(image, 2, 2).slice(0, 3));
  });
});
describe("manifest and page links (R11.1)", () => {
  test("pwa.ts lists a 192 and a 512 PNG, a 512 maskable PNG and an SVG", async () => {
    const { manifestIcons } = await import("../../apps/web/vite/pwa.ts");
    const find = (src) => manifestIcons.find((i) => i.src === src);
    expect(find("/icons/icon-192.png")).toMatchObject({ sizes: "192x192", type: "image/png" });
    expect(find("/icons/icon-512.png")).toMatchObject({ sizes: "512x512", type: "image/png", purpose: "any" });
    expect(find("/icons/icon-maskable-512.png")).toMatchObject({ sizes: "512x512", type: "image/png", purpose: "maskable" });
    expect(find("/icons/icon.svg")).toMatchObject({ sizes: "any", type: "image/svg+xml" });
  });
  test("index.html links the 180 px apple-touch icon and the SVG icon", () => {
    const html = read("apps/web/index.html").toString("utf8");
    expect(html).toMatch(/<link rel="apple-touch-icon"[^>]*href="\/icons\/apple-touch-icon\.png"/);
    expect(html).toMatch(/<link rel="icon"[^>]*href="\/icons\/icon\.svg"/);
  });
});
