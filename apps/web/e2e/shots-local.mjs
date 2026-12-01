// Screenshot the local production build without a server: Playwright serves dist/ via request interception.
// Usage: node e2e/shots-local.mjs <outDir> [mode=sim] [waitSec=14]
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";

const out = process.argv[2] ?? "/tmp/shots";
const mode = process.argv[3] ?? "sim";
const waitSec = Number(process.argv[4] ?? 14);
const dist = join(import.meta.dirname, "..", "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png" };
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [name, vp, mobile] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  await ctx.route("http://opsonin.local/**", async (route) => {
    const p = new URL(route.request().url()).pathname;
    const file = join(dist, p === "/" ? "index.html" : p);
    try { await route.fulfill({ body: await readFile(file), contentType: types[extname(file)] ?? "application/octet-stream" }); }
    catch { await route.fulfill({ body: await readFile(join(dist, "index.html")), contentType: "text/html" }); }
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  await page.goto(`http://opsonin.local/?mode=${mode}&speed=2`, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /Compromise/ }).first().click();
  await page.waitForTimeout(waitSec * 1000);
  await page.screenshot({ path: `${out}/${name}-${mode}.png` });
  console.log(name, mode, "errors:", errs.length ? errs.join(" || ") : "none");
  await ctx.close();
}
await browser.close();
