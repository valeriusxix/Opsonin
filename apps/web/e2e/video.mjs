// Records the demo story against the deployed app, with in-page captions, at 1280x720.
// Every tx shown comes from the live services on qorechain-diana. Output: <outDir>/raw.webm (+ featured.png)
import { chromium } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const base = process.argv[2] ?? "https://web-production-168263c2.up.railway.app";
const outDir = process.argv[3] ?? "media";
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: outDir, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
const wait = (s) => page.waitForTimeout(s * 1000);

async function caption(title, sub = "") {
  await page.evaluate(([t, s]) => {
    let el = document.getElementById("cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "cap";
      el.style.cssText = "position:fixed;left:24px;right:420px;bottom:28px;z-index:99;pointer-events:none;font-family:'Archivo Variable',system-ui;text-align:center";
      document.body.appendChild(el);
    }
    el.innerHTML = t ? `<div style="display:inline-block;background:rgba(7,9,12,.86);border:1px solid #1e2a36;border-radius:14px;padding:12px 20px;max-width:760px">
      <div style="font-size:24px;font-weight:700;color:#e6edf3;line-height:1.25">${t}</div>
      ${s ? `<div style="font-size:15px;color:#93a3b5;margin-top:6px;line-height:1.35">${s}</div>` : ""}</div>` : "";
  }, [title, sub]);
}
const click = (name) => page.getByRole("button", { name }).first().click({ timeout: 90_000 });

// 0:00 hook: unprotected world
await page.goto(`${base}/?mode=sim&speed=3`, { waitUntil: "networkidle" });
await wait(1.5);
await click(/View: Immune/);
await caption("One robot is compromised.", "Unprotected fleet (simulation, 3× speed): a worm spreads robot to robot over proximity and shared topics.");
await click(/Compromise/);
await wait(19);
await caption("Without an immune system, the fleet is lost.", "Same seed, same patient zero. Watch the magenta curve.");
await wait(6);
// 0:25 immune world, same seed
await click(/View: Unprotected/);
await caption("Same outbreak, with Opsonin.", "A rules-based sentinel scores telemetry (R1–R7) and quarantines infected robots. Stop is always honoured.");
await wait(12);
await caption("Contained in seconds.", "Quarantine is restrict-only and rate-capped: the agent is on a leash.");
await wait(7);
// 0:50 live chain
await click(/Live chain/);
await wait(3);
await caption("Now on the real chain: qorechain-diana.", "The sentinel can only send from a scoped EVM window: FleetRegistry only, tx / value / time limits.");
await click(/Compromise/);
await wait(10);
await caption("Every quarantine is a real transaction.", "Batched, signed by the sentinel, confirmed on testnet. Links open the explorer.");
await wait(12);
// 1:15 stolen key
await caption("A thief steals the owner's classical key…", "…and tries to release the infected robots.");
await wait(3);
await click(/Try stolen classical key/);
await wait(6);
await caption("Refused by the chain: BadPqSignature.", "A stolen key can only stop robots.");
await wait(8);
// 1:35 PQ release
await caption("The owner releases with ML-DSA-87.", "A 4,627-byte post-quantum signature, verified on chain by the pqcVerify precompile.");
await click(/Release \(ML-DSA-87\)/);
await wait(14);
await caption("Only a post-quantum key can bring them back.", "Release, sentinel rotation and cap changes are all PQ-gated.");
await wait(8);
await page.screenshot({ path: join(outDir, "featured-live.png") });
// 2:05 limits + end card
await caption("Honest limits", "Simulated robots · author-modelled worm (no exploit code) · testnet only · chain not in the real-time loop");
await wait(9);
await caption("Opsonin: an immune system for robot fleets", "github.com/valeriusxix/Opsonin · web-production-168263c2.up.railway.app");
await wait(8);
await ctx.close();
await browser.close();
const f = readdirSync(outDir).find((n) => n.endsWith(".webm") && n !== "raw.webm");
if (f) renameSync(join(outDir, f), join(outDir, "raw.webm"));
console.log("recorded", join(outDir, "raw.webm"));
