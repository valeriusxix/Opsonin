/**
 * Data controller.
 *  - Live mode: WebSocket to the Railway sentinel (real qorechain-diana txs).
 *  - Replay mode: a recording of the live stream (real, already-confirmed txs), played back offline.
 *    Used automatically when the live sentinel is unreachable. Clearly labelled; it sends nothing.
 *  - Simulation mode: local Web Worker (no transactions, clearly labelled).
 * Every tx hash shown in the UI comes from the sentinel/release services or from a recording of them;
 * none is invented here. `scripts/record-replay.ts --verify` re-checks every recorded hash on chain.
 */
import { SENTINEL_WS, RELEASE_URL_DEFAULT, REPLAY_URL, robotLabel } from "./config.ts";
import { useStore, ingestFrame, launchAntibodies, type Incident } from "./store.ts";
import { RULE_TEXT, type Rule } from "@opsonin/sentinel";

const S = () => useStore.getState();
let ws: WebSocket | null = null;
let worker: Worker | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let replayTimer: ReturnType<typeof setTimeout> | undefined;
let lastSimFrame: any = null;
/** Live: the sentinel replays recent events on connect; only events after the first frame are news. */
let streamCaughtUp = false;

/** The release service holds the demo owner's ML-DSA-87 key; a production owner signs on their own device. */
export const DEMO_KEY_NOTE = "demo: the owner's ML-DSA-87 key is held by the release service";

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function describeIncident(robot: number, hits: Record<string, number>, score: number): string {
  const top = Object.entries(hits).sort((a, b) => b[1] - a[1]).slice(0, 2)
    .map(([r, n]) => `${r} ${RULE_TEXT[r as Rule] ?? r}${n > 1 ? ` ×${n}` : ""}`).join("; ");
  return `${robotLabel(robot)} isolated: ${top || "rule threshold crossed"}. Risk ${score.toFixed(1)}.`;
}

// ------------------------------------------------------- live stream messages

/** Apply one message from the live sentinel stream (or from a recording of it). */
function onStream(m: any, replay = false) {
  const st = S();
  const rec = replay ? " (recorded)" : "";
  switch (m.type) {
    case "hello":
      st.set({ fleet: m.fleet, registry: m.registry ?? st.registry, sentinelAddr: m.account?.evm ?? "", ...(replay ? {} : { conn: "online", chain: "online", releaseUrl: m.releaseUrl || RELEASE_URL_DEFAULT }) });
      break;
    case "frame": {
      streamCaughtUp = true;
      ingestFrame(new Float32Array(b64(m.pos).buffer), new Float32Array(b64(m.yaw).buffer), b64(m.state));
      st.set({ counts: m.counts, outbreak: m.outbreak ?? null });
      if (Math.round(m.t * 10) % 10 === 0 || replay) st.pushHistory(m.counts.infected);
      break;
    }
    case "window":
      st.set({ window: m });
      break;
    case "budget":
      st.set({ budget: { remaining: m.remaining, cap: m.cap, overCap: m.overCap } });
      break;
    case "chain":
      if (!replay) st.set({ chain: m.status });
      break;
    case "compromised":
      if (!replay && !streamCaughtUp) break;
      st.say(`${robotLabel(m.robot)} compromised.${replay ? " (recorded outbreak)" : " Watch the sentinel respond."}`);
      break;
    case "refused":
      st.say(m.reason);
      break;
    case "synced":
      if (m.released?.length) st.pushTx({ key: `sync-${Date.now()}`, kind: "release", robots: m.released, status: "confirmed", note: `owner release seen on chain${rec}`, at: Date.now() });
      break;
    case "batch": {
      const key = `q-${m.id}-${m.robots.join(",")}`;
      const kind = m.by === "owner" ? "escalation" : "quarantine";
      if (m.status === "pending" && !m.tx) {
        launchAntibodies(m.robots);
        st.pushIncidents(m.incidents as Incident[]);
        st.pushTx({ key, kind, robots: m.robots, status: "pending", note: (m.by === "owner" ? "sentinel cap reached: owner quarantines the rest" : "sentinel batch submitted") + rec, at: Date.now() });
      } else {
        if (!st.txs.some((t) => t.key === key)) st.pushTx({ key, kind, robots: m.robots, status: m.status, at: Date.now() });
        st.upsertTx(key, { status: m.status, ...(m.tx ? { tx: m.tx } : {}), ...(m.reason ? { note: m.reason } : {}) });
      }
      break;
    }
    // Recorded calls to the release service (replay only).
    case "release-result":
      if (m.ok) st.pushTx({ key: `rrel-${m.tx}`, kind: "release", robots: m.robots, status: "confirmed", tx: m.tx, note: `ML-DSA-87 signature (${m.sigBytes} B) verified on chain by pqcVerify${rec}`, at: Date.now() });
      break;
    case "attack-result":
      if (m.refused) st.pushTx({ key: `ratk-${m.at}`, kind: "attack", robots: m.robots, status: "refused", note: `chain refused: ${m.revert}. Classical key alone cannot release${rec}.`, at: Date.now() });
      break;
  }
}

function connectLive() {
  clearTimeout(reconnectTimer);
  S().set({ conn: "connecting" });
  const sock = new WebSocket(SENTINEL_WS);
  ws = sock;
  streamCaughtUp = false;
  const failTimer = setTimeout(() => { if (S().conn !== "online") sock.close(); }, 8000);
  sock.onopen = () => clearTimeout(failTimer);
  sock.onclose = () => {
    if (ws !== sock) return;
    S().set({ conn: "offline", chain: "n/a" });
    if (S().mode === "live") reconnectTimer = setTimeout(connectLive, 5000);
  };
  sock.onmessage = (ev) => {
    let m: any;
    try { m = JSON.parse(ev.data); } catch { return; }
    onStream(m);
  };
}

async function post(path: string, robots: number[]) {
  const url = S().releaseUrl || RELEASE_URL_DEFAULT;
  const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ robots }) });
  return r.json().catch(() => ({ ok: false, reason: `HTTP ${r.status}` }));
}

// ---------------------------------------------------------------- replay

type Recording = { recordedAt: string; durationSec: number; hello: any; frames: any[]; events: Array<{ t: number; m: any }> };
let recording: Recording | null = null;

async function startReplay() {
  S().set({ conn: "offline", chain: "n/a" });
  try {
    recording ??= (await (await fetch(REPLAY_URL)).json()) as Recording;
  } catch {
    S().say("Recorded replay unavailable: showing the local simulation instead.");
    return setMode("sim");
  }
  if (S().mode !== "replay") return;
  const rec = recording;
  S().set({ replayAt: rec.recordedAt });
  onStream(rec.hello, true);
  const loop = () => {
    // Each pass restarts from a clean ledger so the recording reads as one story.
    S().set({ incidents: [], txs: [], history: { immune: [], unprotected: [] }, budget: null });
    const t0 = performance.now();
    let fi = 0, ei = 0;
    const step = () => {
      if (S().mode !== "replay") return;
      const t = (performance.now() - t0) / 1000;
      while (ei < rec.events.length && rec.events[ei]!.t <= t) onStream(rec.events[ei++]!.m, true);
      let f: any = null;
      while (fi < rec.frames.length && rec.frames[fi]!.t <= t) f = rec.frames[fi++];
      if (f) onStream(f, true);
      if (t > rec.durationSec + 4) return loop();
      replayTimer = setTimeout(step, 50);
    };
    step();
  };
  loop();
}

// ------------------------------------------------------------------- sim

/** ?speed=2..4 fast-forwards the simulation (labelled in the badge). */
export function simSpeed() {
  const s = Number(new URLSearchParams(location.search).get("speed") ?? 1);
  return Number.isFinite(s) ? Math.max(1, Math.min(4, Math.round(s))) : 1;
}

function startSim() {
  worker?.terminate();
  worker = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (ev) => {
    const m = ev.data;
    const st = S();
    if (m.type === "hello") st.set({ fleet: m.fleet, conn: "offline", chain: "n/a" });
    else if (m.type === "frame") {
      lastSimFrame = m;
      const w = st.view === "immune" ? m.immune : m.unprotected;
      ingestFrame(w.pos, w.yaw, w.state);
      st.set({ counts: w.counts, outbreak: w.outbreak });
      if (m.sample) st.pushHistory(m.immune.counts.infected, m.unprotected.counts.infected);
    } else if (m.type === "batch") {
      launchAntibodies(m.robots);
      st.pushIncidents(m.incidents.map((i: any) => ({ ...i, label: robotLabel(i.robot), text: describeIncident(i.robot, i.hits, i.score) })));
      st.pushTx({ key: `sim-${Date.now()}-${m.robots.join(",")}`, kind: m.by === "owner" ? "escalation" : "quarantine", robots: m.robots, status: "local", note: "simulation: not sent to chain", at: Date.now() });
    } else if (m.type === "compromised") st.say(`${robotLabel(m.robot)} compromised in both worlds (same seed).`);
    else if (m.type === "refused") st.say(m.reason);
    else if (m.type === "released") st.pushTx({ key: `simrel-${Date.now()}`, kind: "release", robots: m.robots, status: "local", note: "simulation: local release", at: Date.now() });
  };
  worker.postMessage({ type: "start", seed: 1, robots: 60, speed: simSpeed() });
}

// --------------------------------------------------------------- actions

export function setMode(mode: "live" | "sim" | "replay") {
  const st = S();
  st.set({ mode, history: { immune: [], unprotected: [] }, incidents: [], txs: [], window: null, budget: null, selected: null, counts: null, outbreak: null, replayAt: null });
  frame_reset();
  clearTimeout(replayTimer);
  if (mode !== "live") { const w = ws; ws = null; w?.close(); }
  if (mode !== "sim") { worker?.terminate(); worker = null; }
  if (mode === "live") connectLive();
  else if (mode === "sim") startSim();
  else void startReplay();
}

function frame_reset() {
  ingestFrame(new Float32Array(0), new Float32Array(0), new Uint8Array(0));
}

export function setView(view: "immune" | "unprotected") {
  S().set({ view });
  if (lastSimFrame) {
    const w = view === "immune" ? lastSimFrame.immune : lastSimFrame.unprotected;
    ingestFrame(w.pos, w.yaw, w.state);
    S().set({ counts: w.counts, outbreak: w.outbreak });
  }
}

const REPLAY_ONLY = "Offline replay: this recorded outbreak plays by itself. Switch to Live chain or Simulation to act.";

export function compromise(robot?: number) {
  if (S().mode === "replay") return S().say(REPLAY_ONLY);
  if (S().mode === "sim") return worker?.postMessage({ type: "compromise", robot });
  if (ws?.readyState !== 1) return S().say("Not connected to the live sentinel. Try Simulation mode.");
  ws!.send(JSON.stringify({ type: "compromise", ...(robot !== undefined ? { robot } : {}) }));
}

export async function release(robots: number[]) {
  const st = S();
  if (st.mode === "replay") return st.say(REPLAY_ONLY);
  if (!robots.length) return st.say("No quarantined robot selected.");
  if (st.mode === "sim") return worker?.postMessage({ type: "release", robots });
  const key = `rel-${Date.now()}`;
  st.pushTx({ key, kind: "release", robots, status: "pending", note: `owner signing with ML-DSA-87… (${DEMO_KEY_NOTE})`, at: Date.now() });
  try {
    const r = await post("/release", robots.slice(0, 20));
    if (r.ok) st.upsertTx(key, { status: "confirmed", tx: r.tx, robots: r.robots, note: `ML-DSA-87 signature (${r.sigBytes} B) verified on chain by pqcVerify (${DEMO_KEY_NOTE})` });
    else st.upsertTx(key, { status: "failed", note: r.reason ?? r.error ?? "failed" });
  } catch {
    st.upsertTx(key, { status: "failed", note: "release service unreachable" });
  }
}

export async function attack(robots: number[]) {
  const st = S();
  if (st.mode === "replay") return st.say(REPLAY_ONLY);
  if (!robots.length) return st.say("Quarantine a robot first, then try to free it with the stolen key.");
  if (st.mode === "sim") return st.say("The stolen-key attack runs against the real contract: switch to Live chain.");
  const key = `atk-${Date.now()}`;
  st.pushTx({ key, kind: "attack", robots, status: "pending", note: "thief signs release with stolen classical key…", at: Date.now() });
  try {
    const r = await post("/attack", robots.slice(0, 1));
    if (r.refused) st.upsertTx(key, { status: "refused", note: `chain refused: ${r.revert}. Classical key alone cannot release.` });
    else st.upsertTx(key, { status: "failed", note: r.reason ?? "unexpected" });
  } catch {
    st.upsertTx(key, { status: "failed", note: "release service unreachable" });
  }
}

export async function escalate(robots: number[]) {
  const st = S();
  if (!robots.length || st.mode !== "live") return;
  const key = `esc-${Date.now()}`;
  st.pushTx({ key, kind: "escalation", robots, status: "pending", note: "owner quarantines beyond the sentinel cap", at: Date.now() });
  try {
    const r = await post("/escalate", robots.slice(0, 20));
    st.upsertTx(key, r.ok ? { status: "confirmed", tx: r.tx } : { status: "failed", note: r.reason ?? "failed" });
  } catch {
    st.upsertTx(key, { status: "failed", note: "release service unreachable" });
  }
}

let booted = false;
export function boot() {
  if (booted) return;
  booted = true;
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4 || matchMedia("(prefers-reduced-motion: reduce)").matches;
  S().set({ lowPower });
  const q = new URLSearchParams(location.search).get("mode");
  setMode(q === "sim" ? "sim" : q === "replay" ? "replay" : "live");
  // If live does not come up, fall back to the recorded replay (real txs) so the page always works.
  setTimeout(() => {
    if (S().mode === "live" && S().conn !== "online") {
      S().say("Live sentinel unreachable: playing a recording of the live chain (real, already-confirmed txs; nothing is sent).");
      setMode("replay");
    }
  }, 9000);
}
