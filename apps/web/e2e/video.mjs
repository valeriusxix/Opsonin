// Records the demo story against the deployed app at 1920x1080, with in-page captions.
// Every tx shown comes from the live services on qorechain-diana (nothing is mocked).
//
//   node e2e/video.mjs [url] [outDir] [--software]
//
// Frames are captured with the Chrome DevTools screencast (JPEG q90) and assembled with ffmpeg
// (must be on PATH) into <outDir>/raw.mp4 at 30 fps. <outDir>/scenes.json lists when each scene
// starts (seconds into raw.mp4), for editing. --software renders with SwiftShader instead of the GPU.
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const base = args[0] ?? "https://opsonin.up.railway.app";
const outDir = resolve(args[1] ?? "media");
const software = process.argv.includes("--software");
const W = 1920, H = 1080;
const framesDir = join(outDir, "frames");
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

const browser = await chromium.launch({
  args: software
    ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    : ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const wait = (s) => page.waitForTimeout(s * 1000);

// ------------------------------------------------------------ screencast capture
const cdp = await ctx.newCDPSession(page);
const frames = []; // { file, t }
let writing = Promise.resolve();
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  const file = join(framesDir, `${String(frames.length).padStart(6, "0")}.jpg`);
  frames.push({ file, t: metadata.timestamp });
  writing = writing.then(() => writeFileSync(file, Buffer.from(data, "base64")));
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
const startCast = () => cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const scenes = [];
const scene = (name) => { scenes.push({ name, wall: Date.now() / 1000 }); console.log(`[scene] ${name}`); };

// ------------------------------------------------------------ helpers
async function caption(title, sub = "") {
  await page.evaluate(([t, s]) => {
    if (!document.getElementById("cap-style")) {
      const st = document.createElement("style");
      st.id = "cap-style";
      // The pitch paragraph sits where captions go; hide it while recording.
      st.textContent = `.max-w-\\[440px\\]{visibility:hidden!important}
        #cap{position:fixed;left:40px;bottom:112px;z-index:99;pointer-events:none;max-width:min(860px,calc(100% - 480px));transition:opacity .35s}
        #cap .t{font-family:"Chakra Petch",system-ui;font-weight:600;font-size:30px;line-height:1.2;color:#f3f4f6}
        #cap .s{font-family:"Chakra Petch",system-ui;font-size:19px;line-height:1.4;color:#c8cdd4;margin-top:8px}
        #cap .box{background:rgb(10 11 13 / .82);border:1px solid #2a2d31;border-radius:14px;padding:16px 22px;backdrop-filter:blur(6px)}
        #cap .k{font-family:"Orbitron Variable",system-ui;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#8e949c;margin-bottom:8px}`;
      document.head.appendChild(st);
    }
    let el = document.getElementById("cap");
    if (!el) { el = document.createElement("div"); el.id = "cap"; document.body.appendChild(el); }
    el.style.opacity = t ? "1" : "0";
    if (t) el.innerHTML = `<div class="box"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
  }, [title, sub]);
}
const btn = (name) => page.getByRole("button", { name }).first();
const click = async (name) => btn(name).click({ timeout: 90_000 });
const fleet = async () => {
  const t = ((await page.locator("section[aria-label=Fleet] dl").first().textContent().catch(() => "")) || "").replace(/\s+/g, "");
  const n = (k) => Number(t.match(new RegExp(`${k}(\\d+)`))?.[1] ?? 0);
  return { healthy: n("Healthy"), infected: n("Infected"), quarantined: n("Quarantined"), lost: n("Lost") };
};
const ledger = async () => ((await page.locator("section[aria-label=Ledger]").first().textContent().catch(() => "")) || "").replace(/\s+/g, " ");
const toast = async () => ((await page.locator("[role=status]").first().textContent().catch(() => "")) || "").trim();
async function until(pred, maxSec, stepMs = 500) {
  const end = Date.now() + maxSec * 1000;
  while (Date.now() < end) { if (await pred()) return true; await page.waitForTimeout(stepMs); }
  return false;
}
const scrollHud = (to) => page.locator("aside").first().evaluate((el, to) => el.scrollTo({ top: to === "bottom" ? el.scrollHeight : 0, behavior: "smooth" }), to);

// ------------------------------------------------------------ story
await page.goto(`${base}/?mode=sim&speed=3`, { waitUntil: "networkidle" });
await wait(2);
await startCast();
await wait(1);

scene("sim-unprotected");
await click(/View unprotected/);
await caption("One robot is compromised.", "Simulation, 3× speed, no fleet immune system: a worm spreads robot to robot over proximity and shared topics.");
await wait(1.5);
await click(/Compromise/);
await until(async () => (await fleet()).lost >= 45, 40);
await caption("Without an immune system, the fleet is lost.", "Same seed, same patient zero in both worlds. The orange curve is the unprotected fleet.");
await wait(5);

scene("sim-immune");
await click(/View immune/);
await caption("Same outbreak, with Opsonin.", "A rules-based sentinel scores telemetry (R1–R7) and quarantines infected robots. No LLM decides anything.");
await wait(7);
await caption("Contained in seconds.", "Quarantine is restrict-only and rate-capped at 20 robots per 60 blocks: the agent is on a leash.");
await wait(6);

scene("live-connect");
await caption("");
await click(/^Live chain$/);
await until(async () => /qorechain-diana live/i.test(await page.locator("[aria-live=polite]").first().textContent().catch(() => "")), 30);
await caption("Now on the real chain: qorechain-diana.", "The sentinel sends only from a scoped EVM window: FleetRegistry only, with tx, value and time limits.");
await wait(5);

// The live fleet is shared and runs one outbreak at a time; retry if another visitor's is still running.
let started = false;
for (let i = 0; i < 20 && !started; i++) {
  await click(/Compromise/);
  await wait(2);
  const t = await toast();
  started = /compromised/i.test(t) || (await fleet()).infected > 0;
  if (!started) { console.log("refused:", t); scene("live-wait"); await caption(""); await wait(15); }
}
if (!started) throw new Error("the live fleet refused every compromise");
scene("live-outbreak");
await caption("Every quarantine is a real transaction.", "Batched and signed by the sentinel, confirmed on testnet. Ledger links open the explorer.");
await scrollHud("bottom");
await until(async () => /confirmed\s*quarantine/i.test(await ledger()) && (await fleet()).infected === 0, 90);
await wait(2);
await caption("Contained on chain.", "Robots cache the on-chain quarantine set; the chain is not in the real-time control loop.");
await wait(5);

scene("live-attack");
await caption("A thief steals the owner's classical key…", "…and tries to release a quarantined robot.");
await wait(3);
await click(/Try stolen key/);
await until(async () => /refused/i.test(await ledger()), 30);
await caption("Refused by the chain: BadPqSignature.", "A stolen key can only stop robots.");
await wait(6);

scene("live-release");
await caption("The owner releases with ML-DSA-87.", "A 4,627-byte post-quantum signature, verified on chain by the pqcVerify precompile. (Demo: the owner's key is held by a separate release service.)");
await click(/Release · ML-DSA-87/);
await until(async () => /verified on chain by pqcVerify/i.test(await ledger()), 60);
await wait(2);
await caption("Only a post-quantum key can bring them back.", "Release, sentinel rotation and cap changes are all gated by the owner's ML-DSA-87 key.");
await wait(5);

scene("leash");
await scrollHud("top");
await caption("Two leashes on the agent.", "Scoped EVM window for every send, and a spending rule: the sentinel's agent key may only call quarantine(), outflow ≤ 1 uqor a day.");
await wait(7);

scene("explorer");
await caption("");
await page.goto("https://explore.qore.network/tx/B461BB3173814711B8E9D85241D0F6C8777B80E31C8CB35B5758503361E8622A?network=testnet", { waitUntil: "networkidle" });
await wait(2);
await page.getByText(/Signature security/i).first().scrollIntoViewIfNeeded().catch(() => {});
await page.evaluate(() => window.scrollBy({ top: -120, behavior: "smooth" }));
await caption("Windows are opened with hybrid signatures.", "secp256k1 + ML-DSA-87 (FIPS 204), verified on chain: a stolen classical key cannot widen the agent's powers.");
await wait(7);
scene("end");
await caption("");
await wait(0.5);

await cdp.send("Page.stopScreencast");
await writing;
await ctx.close();
await browser.close();

// ------------------------------------------------------------ assemble raw.mp4 (30 fps)
const t0 = frames[0].t;
const list = frames.map((f, i) => `file '${f.file.replace(/\\/g, "/")}'\nduration ${Math.max(1 / 60, (frames[i + 1]?.t ?? f.t + 1 / 30) - f.t).toFixed(4)}`).join("\n");
writeFileSync(join(outDir, "frames.txt"), `ffconcat version 1.0\n${list}\nfile '${frames.at(-1).file.replace(/\\/g, "/")}'\n`);
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", join(outDir, "frames.txt"), "-vf", `scale=${W}:${H}:flags=lanczos,fps=30`, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", join(outDir, "raw.mp4")], { stdio: "inherit" });
writeFileSync(join(outDir, "scenes.json"), JSON.stringify(scenes.map((s) => ({ name: s.name, at: Number((s.wall - t0).toFixed(2)) })), null, 2));
console.log(`recorded ${frames.length} frames over ${(frames.at(-1).t - t0).toFixed(1)} s -> ${join(outDir, "raw.mp4")}`);
