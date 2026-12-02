// Renders the video's title / limits / end cards as 1920x1080 PNGs in the app's own fonts.
//   node e2e/cards.mjs [url] [outDir]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const base = process.argv[2] ?? "https://opsonin.up.railway.app";
const outDir = resolve(process.argv[3] ?? "media");
mkdirSync(outDir, { recursive: true });

const shell = (inner) => `
<div style="position:fixed;inset:0;background:radial-gradient(circle at 50% 46%,#16171a 0%,#000 64%);display:grid;place-items:center;z-index:999">
  <div style="position:absolute;inset:0;background-image:linear-gradient(#ffffff08 1px,transparent 1px),linear-gradient(90deg,#ffffff08 1px,transparent 1px);background-size:80px 80px"></div>
  <div style="position:relative;text-align:center;max-width:1400px;padding:0 80px">${inner}</div>
</div>`;
const kicker = (t) => `<div style="font-family:'Orbitron Variable';font-size:18px;letter-spacing:.32em;text-transform:uppercase;color:#8e949c">${t}</div>`;
const title = (t, size = 150) => `<div style="font-family:'Orbitron Variable';font-weight:700;font-size:${size}px;letter-spacing:.05em;color:#f3f4f6;line-height:1">${t}</div>`;
const line = (t, size = 34, color = "#c8cdd4", mt = 28) => `<div style="font-family:'Chakra Petch';font-size:${size}px;line-height:1.35;color:${color};margin-top:${mt}px">${t}</div>`;
const pitch = `A stolen key can only <span style="color:#ff6a2b">stop</span> robots. Only a <span style="color:#cdefff">post-quantum key</span> can bring them back.`;

const cards = {
  "card-title": shell(`
    <svg viewBox="0 0 48 48" style="width:104px;height:104px;margin:0 auto 40px;display:block;color:#f3f4f6"><path d="M41 17.5A19 19 0 1 1 30.5 6.1" fill="none" stroke="currentColor" stroke-width="4.2"/><path d="M35.2 21.2A12.5 12.5 0 1 1 27.4 12" fill="none" stroke="currentColor" stroke-width="3.4" opacity=".72"/><circle cx="24" cy="24" r="5.2" fill="currentColor"/><path d="M33.5 4.5 43.5 14.5" stroke="currentColor" stroke-width="2.4" opacity=".9"/></svg>
    ${title("OPSONIN")}
    ${line("An immune system for robot fleets, on QoreChain", 40, "#f3f4f6", 34)}
    ${line(pitch, 30)}
    <div style="margin-top:56px">${kicker("Post-Quantum AI Agents · qorechain-diana testnet")}</div>`),
  "card-limits": shell(`
    ${kicker("Honest limits")}
    <div style="margin-top:36px;text-align:left;display:inline-block">
      ${["Robots are simulated; the worm is an author-modelled probabilistic model, with no exploit code.",
         "Testnet only. The chain is not in the real-time control loop: robots cache the quarantine set (~2–4 s to confirm).",
         "Demo keys live in server-side services; a production owner signs on their own device.",
         "The spending rule is proven on chain; the hosted sentinel still sends through its scoped window.",
         "Incident reports come from a template. No LLM decides anything."]
        .map((t) => `<div style="font-family:'Chakra Petch';font-size:32px;line-height:1.35;color:#c8cdd4;margin:18px 0;padding-left:34px;position:relative"><span style="position:absolute;left:0;color:#8e949c">—</span>${t}</div>`).join("")}
    </div>`),
  "card-end": shell(`
    ${title("OPSONIN", 110)}
    ${line(pitch, 32, "#f3f4f6", 34)}
    <div style="margin-top:60px;font-family:'JetBrains Mono';font-size:30px;line-height:1.7;color:#cdefff">opsonin.up.railway.app<br>github.com/valeriusxix/Opsonin</div>
    <div style="margin-top:44px">${kicker("FleetRegistry on qorechain-diana · Apache-2.0")}</div>`),
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(`${base}/?mode=sim`, { waitUntil: "networkidle" }); // loads the app's self-hosted fonts
for (const [name, html] of Object.entries(cards)) {
  await page.evaluate((h) => {
    document.getElementById("card")?.remove();
    const d = document.createElement("div");
    d.id = "card";
    d.innerHTML = h;
    document.body.appendChild(d);
  }, html);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  console.log("wrote", join(outDir, `${name}.png`));
}
await browser.close();
