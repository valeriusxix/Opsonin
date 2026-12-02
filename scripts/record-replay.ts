/**
 * Record the live demo for the web app's "Offline replay" mode, then verify every recorded tx on chain.
 *
 *   npx tsx record-replay.ts            record one outbreak on the shared live fleet (sends real txs via the
 *                                       hosted sentinel/release services: compromise -> quarantines ->
 *                                       stolen-key attempt (eth_call) -> owner ML-DSA-87 release), then verify
 *   npx tsx record-replay.ts --verify   only re-check the hashes in the existing recording
 *
 * Output: apps/web/public/replay/live.json. The web app plays it back, labelled "Offline replay",
 * when the live sentinel is unreachable. Nothing in the recording is synthesised except the HUD's
 * outbreak timer, which is derived from the recorded counts when the stream does not carry it.
 */
import WebSocket from "ws";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createPublicClient, http, type Hex } from "viem";

const OUT = resolve(import.meta.dirname, "../apps/web/public/replay/live.json");
const dep = JSON.parse(readFileSync(resolve(import.meta.dirname, "../deployments/qorechain-diana.json"), "utf8"));
const REGISTRY = (dep.FleetRegistry as string).toLowerCase();
const SENDERS = new Set([dep.owner.evm.toLowerCase(), dep.sentinel.evm.toLowerCase()]);
const SENTINEL_WS = process.env.SENTINEL_WS ?? "wss://sentinel-production-bc015740.up.railway.app";
const RELEASE_URL = process.env.RELEASE_URL ?? "https://release-production-b3c0fdb0.up.railway.app";
const ORIGIN = process.env.WEB_ORIGIN ?? "https://opsonin.up.railway.app"; // the public demo's origin (CORS)
const EVM_RPC = process.env.QORE_EVM_RPC ?? "https://evm-testnet.qore.host";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Rec = { recordedAt: string; network: string; registry: string; durationSec: number; hello: any; frames: any[]; events: Array<{ t: number; m: any }> };

async function verify(rec: Rec) {
  const pub = createPublicClient({ transport: http(EVM_RPC) });
  const hashes = new Map<string, string>();
  for (const { m } of rec.events) {
    if (m.type === "batch" && m.tx) hashes.set(m.tx, m.by === "owner" ? "ownerQuarantine" : "quarantine");
    if (m.type === "release-result" && m.tx) hashes.set(m.tx, "release");
  }
  let bad = 0;
  for (const [h, kind] of hashes) {
    const [tx, rc] = await Promise.all([pub.getTransaction({ hash: h as Hex }), pub.getTransactionReceipt({ hash: h as Hex })]).catch(() => [null, null] as const);
    const ok = !!rc && rc.status === "success" && tx!.to?.toLowerCase() === REGISTRY && SENDERS.has(tx!.from.toLowerCase());
    if (!ok) bad++;
    console.log(`${ok ? "✓" : "✗"} ${kind.padEnd(16)} ${h} ${rc ? `block ${rc.blockNumber} ${rc.status} from ${tx!.from}` : "NOT FOUND"}`);
  }
  console.log(`${hashes.size} recorded txs, ${bad} failed verification`);
  return bad === 0 && hashes.size > 0;
}

async function post(path: string, robots: number[]) {
  const r = await fetch(RELEASE_URL + path, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, "user-agent": "opsonin-recorder/0.1" }, body: JSON.stringify({ robots }) });
  return r.json() as Promise<any>;
}

async function record(): Promise<Rec> {
  const ws = new WebSocket(SENTINEL_WS, { headers: { origin: ORIGIN, "user-agent": "opsonin-recorder/0.1" } });
  let hello: any = null, window: any = null, last: any = null, t0 = 0, frameN = 0;
  const frames: any[] = [];
  const events: Rec["events"] = [];
  let ob: { start: number; end: number | null } | null = null;
  const now = () => (Date.now() - t0) / 1000;
  const push = (m: any) => { if (t0) events.push({ t: Number(now().toFixed(2)), m }); };

  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    if (m.type === "hello") { const { releaseUrl: _drop, ...h } = m; hello = h; return; }
    if (m.type === "window") { window = m; if (t0) push(m); return; }
    if (m.type === "frame") {
      last = m;
      if (!t0 || frameN++ % 2) return; // 5 Hz is enough for playback (the scene interpolates)
      if (!m.outbreak) {
        // Derive the HUD timer from the recorded counts (the hosted sentinel may predate the field).
        if (!ob && m.counts.infected > 0) ob = { start: m.t, end: null };
        if (ob && ob.end === null && m.counts.infected === 0) ob.end = m.t;
        m.outbreak = ob ? { sec: Number(((ob.end ?? m.t) - ob.start).toFixed(1)), contained: ob.end !== null } : null;
      }
      frames.push({ ...m, t: Number(now().toFixed(2)) });
      return;
    }
    if (m.type === "refused") console.log("refused:", m.reason);
    push(m);
  });
  await new Promise((r, j) => { ws.once("open", r); ws.once("error", j); });
  while (!hello || !last) await sleep(200);

  // Start from a calm fleet, then compromise one robot.
  for (let i = 0; ; i++) {
    const c = last.counts;
    if (c.infected === 0 && c.quarantined <= 2) break;
    if (i % 10 === 0) console.log(`waiting for a calm fleet: infected ${c.infected}, quarantined ${c.quarantined}`);
    await sleep(3000);
  }
  t0 = Date.now();
  if (window) push(window);
  let patient: number | null = null;
  ws.on("message", (raw) => { const m = JSON.parse(String(raw)); if (m.type === "compromised") patient = m.robot; });
  for (let i = 0; patient === null && i < 30; i++) { ws.send(JSON.stringify({ type: "compromise" })); await sleep(6000); }
  if (patient === null) throw new Error("could not start an outbreak (refused for 3 minutes)");
  console.log(`compromised ${patient}; recording containment`);

  // Wait until contained and every batch has confirmed (or failed).
  const pending = () => { const st = new Map<string, string>(); for (const { m } of events) if (m.type === "batch") st.set(`${m.id}`, m.status); return [...st.values()].filter((s) => s === "pending").length; };
  for (let i = 0; i < 120; i++) { await sleep(1000); if (now() > 8 && last.counts.infected === 0 && pending() === 0) break; }
  await sleep(4000);
  const q = [...Buffer.from(last.state, "base64")].flatMap((s, i) => (s === 4 ? [i] : []));
  console.log(`contained: ${q.length} quarantined (${q.join(",")}); hold 20 s for the envelope demo`);
  await sleep(20_000);

  // The attacker with the owner's classical key tries to release (eth_call on the release service).
  const atk = await post("/attack", q.slice(0, 1));
  push({ type: "attack-result", ...atk, at: Date.now() });
  console.log("attack:", atk.refused ? `refused ${atk.revert}` : JSON.stringify(atk));
  await sleep(6500);
  // The owner releases with ML-DSA-87.
  const rel = await post("/release", q.slice(0, 20));
  push({ type: "release-result", ...rel });
  console.log("release:", rel.ok ? `${rel.tx} (${rel.sigBytes} B signature)` : JSON.stringify(rel));
  for (let i = 0; i < 20; i++) { await sleep(1000); if (events.some((e) => e.m.type === "synced" && e.t > now() - 20)) break; }
  await sleep(3000);
  ws.close();
  return { recordedAt: new Date(t0).toISOString(), network: "qorechain-diana", registry: dep.FleetRegistry, durationSec: Number(now().toFixed(1)), hello, frames, events };
}

if (process.argv.includes("--verify")) {
  process.exit((await verify(JSON.parse(readFileSync(OUT, "utf8")))) ? 0 : 1);
}
const rec = await record();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(rec));
console.log(`wrote ${OUT}: ${rec.frames.length} frames, ${rec.events.length} events, ${rec.durationSec} s`);
process.exit((await verify(rec)) ? 0 : 1);
