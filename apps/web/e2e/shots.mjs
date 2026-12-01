// Screenshot the app in sim and live modes at phone and desktop sizes; report console errors.
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:4173";
const out = process.argv[3] ?? "/tmp/shots";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [name, vp, mobile] of [["phone", { width: 390, height: 844 }, true], ["desktop", { width: 1440, height: 900 }, false]]) {
  for (const mode of ["sim", "live"]) {
    const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
    page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message.slice(0, 200)));
    await page.goto(`${base}/?mode=${mode}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: /Compromise/ }).first().click();
    await page.waitForTimeout(mode === "sim" ? 14000 : 16000);
    await page.screenshot({ path: `${out}/${name}-${mode}.png` });
    const badge = await page.locator(".badge").first().textContent();
    const counts = await page.locator("dl").first().textContent().catch(() => "");
    console.log(name, mode, "| badge:", badge, "| counts:", (counts || "").replace(/\s+/g, " "), "| errors:", errs.length ? errs.join(" || ") : "none");
    await ctx.close();
  }
}
await browser.close();
