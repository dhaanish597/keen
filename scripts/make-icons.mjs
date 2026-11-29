#!/usr/bin/env node
// Rasterises apps/web/icons/keen.svg to the PWA icons with the existing Playwright Chromium (R11.2).
//   node scripts/make-icons.mjs
// Writes icon-192.png, icon-512.png, icon-maskable-512.png and apple-touch-icon.png (180 px), and
// copies the SVG, into apps/web/public/icons/.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { ICON_DIR, ICON_SOURCE, ICONS } from "./lib/icons.mjs";
const ROOT = resolve(import.meta.dirname, "..");
const svg = readFileSync(join(ROOT, ICON_SOURCE), "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
mkdirSync(join(ROOT, ICON_DIR), { recursive: true });
const browser = await chromium.launch();
try {
  for (const { file, size } of ICONS.filter((i) => i.size !== null)) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><body style="margin:0;background:transparent"><img src="${dataUrl}" width="${size}" height="${size}" style="display:block"></body>`);
    await page.locator("img").evaluate((img) => img.decode());
    writeFileSync(join(ROOT, ICON_DIR, file), await page.screenshot({ type: "png", omitBackground: false }));
    await page.close();
    console.log(`make-icons: ${file} ${size}x${size}`);
  }
} finally {
  await browser.close();
}
copyFileSync(join(ROOT, ICON_SOURCE), join(ROOT, ICON_DIR, "icon.svg"));
console.log("make-icons: icon.svg");
