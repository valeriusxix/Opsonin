/**
 * Data controller. Live mode: WebSocket to the Railway sentinel (real qorechain-diana txs).
 * Simulation mode: local Web Worker (no transactions, clearly labelled).
 * Every tx hash shown in the UI comes from the sentinel/release services; none is invented here.
 */
import { SENTINEL_WS, RELEASE_URL_DEFAULT, robotLabel } from "./config.ts";
import { useStore, ingestFrame, launchAntibodies, type Incident } from "./store.ts";
import { RULE_TEXT, type Rule } from "@opsonin/sentinel";

const S = () => useStore.getState();
let ws: WebSocket | null = null;
let worker: Worker | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let lastSimFrame: any = null;

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function describe(robot: number, hits: Record<string, number>, score: number): string {
  const top = Object.entries(hits).sort((a, b) => b[1] - a[1]).slice(0, 2)
    .map(([r, n]) => `${r} ${RULE_TEXT[r as Rule] ?? r}${n > 1 ? ` ×${n}` : ""}`).join("; ");
  return `${robotLabel(robot)} isolated: ${top || "rule threshold crossed"}. Risk ${score.toFixed(1)}.`;
}

// ------------------------------------------------------------------ live

function connectLive() {
  clearTimeout(reconnectTimer);
  S().set({ conn: "connecting" });
  const sock = new WebSocket(SENTINEL_WS);
  ws = sock;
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
    const st = S();
    switch (m.type) {
      case "hello":
        st.set({ conn: "online", chain: "online", fleet: m.fleet, releaseUrl: m.releaseUrl || RELEASE_URL_DEFAULT, registry: m.registry, sentinelAddr: m.account?.evm ?? "" });
        break;
      case "frame": {
        ingestFrame(new Float32Array(b64(m.pos).buffer), new Float32Array(b64(m.yaw).buffer), b64(m.state));
        st.set({ counts: m.counts });
        if (Math.round(m.t * 10) % 10 === 0) st.pushHistory(m.counts.infected);
        break;
      }
      case "window":
        st.set({ window: m });
        break;
      case "budget":
        st.set({ budget: { remaining: m.remaining, cap: m.cap, overCap: m.overCap } });
        break;
      case "chain":
        st.set({ chain: m.status });
        break;
      case "compromised":
        st.say(`${robotLabel(m.robot)} compromised. Watch the sentinel respond.`);
        break;
      case "refused":
        st.say(m.reason);
        break;
      case "synced":
        if (m.released?.length) st.pushTx({ key: `sync-${Date.now()}`, kind: "release", robots: m.released, status: "confirmed", note: "owner release seen on chain", at: Date.now() });
        break;
      case "batch": {
        const key = `q-${m.id}-${m.robots.join(",")}`;
        if (m.status === "pending" && !m.tx) {
          launchAntibodies(m.robots);
          st.pushIncidents(m.incidents as Incident[]);
          st.pushTx({ key, kind: m.by === "owner" ? "escalation" : "quarantine", robots: m.robots, status: "pending", note: m.by === "owner" ? "sentinel cap reached: owner quarantines the rest" : "sentinel batch submitted", at: Date.now() });
        } else {
          if (!st.txs.some((t) => t.key === key)) st.pushTx({ key, kind: m.by === "owner" ? "escalation" : "quarantine", robots: m.robots, status: m.status, at: Date.now() });
          st.upsertTx(key, { status: m.status, ...(m.tx ? { tx: m.tx } : {}), ...(m.reason ? { note: m.reason } : {}) });
        }
        break;
      }
    }
  };
}

async function post(path: string, robots: number[]) {
  const url = S().releaseUrl || RELEASE_URL_DEFAULT;
  const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ robots }) });
  return r.json().catch(() => ({ ok: false, reason: `HTTP ${r.status}` }));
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
      st.set({ counts: w.counts });
      if (m.sample) st.pushHistory(m.immune.counts.infected, m.unprotected.counts.infected);
    } else if (m.type === "batch") {
      launchAntibodies(m.robots);
      st.pushIncidents(m.incidents.map((i: any) => ({ ...i, label: robotLabel(i.robot), text: describe(i.robot, i.hits, i.score) })));
      st.pushTx({ key: `sim-${Date.now()}-${m.robots.join(",")}`, kind: m.by === "owner" ? "escalation" : "quarantine", robots: m.robots, status: "local", note: "simulation: not sent to chain", at: Date.now() });
    } else if (m.type === "compromised") st.say(`${robotLabel(m.robot)} compromised in both worlds (same seed).`);
    else if (m.type === "refused") st.say(m.reason);
    else if (m.type === "released") st.pushTx({ key: `simrel-${Date.now()}`, kind: "release", robots: m.robots, status: "local", note: "simulation: local release", at: Date.now() });
  };
  worker.postMessage({ type: "start", seed: 1, robots: 60, speed: simSpeed() });
}

// --------------------------------------------------------------- actions

export function setMode(mode: "live" | "sim") {
  const st = S();
  st.set({ mode, history: { immune: [], unprotected: [] }, incidents: [], txs: [], window: null, budget: null, selected: null, counts: null });
  frame_reset();
  if (mode === "live") { worker?.terminate(); worker = null; connectLive(); }
  else { const w = ws; ws = null; w?.close(); startSim(); }
}

function frame_reset() {
  ingestFrame(new Float32Array(0), new Float32Array(0), new Uint8Array(0));
}

export function setView(view: "immune" | "unprotected") {
  S().set({ view });
  if (lastSimFrame) {
    const w = view === "immune" ? lastSimFrame.immune : lastSimFrame.unprotected;
    ingestFrame(w.pos, w.yaw, w.state);
  }
}

export function compromise(robot?: number) {
  if (S().mode === "sim") return worker?.postMessage({ type: "compromise", robot });
  if (!ws || ws.readyState !== 1) return S().say("Not connected to the live sentinel. Try Simulation mode.");
  ws.send(JSON.stringify({ type: "compromise", ...(robot !== undefined ? { robot } : {}) }));
}

export async function release(robots: number[]) {
  const st = S();
  if (!robots.length) return st.say("No quarantined robot selected.");
  if (st.mode === "sim") return worker?.postMessage({ type: "release", robots });
  const key = `rel-${Date.now()}`;
  st.pushTx({ key, kind: "release", robots, status: "pending", note: "owner signing with ML-DSA-87…", at: Date.now() });
  try {
    const r = await post("/release", robots.slice(0, 20));
    if (r.ok) st.upsertTx(key, { status: "confirmed", tx: r.tx, robots: r.robots, note: `ML-DSA-87 signature (${r.sigBytes} B) verified on chain by pqcVerify` });
    else st.upsertTx(key, { status: "failed", note: r.reason ?? r.error ?? "failed" });
  } catch {
    st.upsertTx(key, { status: "failed", note: "release service unreachable" });
  }
}

export async function attack(robots: number[]) {
  const st = S();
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
  if (!robots.length) return;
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
  const wantSim = new URLSearchParams(location.search).get("mode") === "sim";
  setMode(wantSim ? "sim" : "live");
  // If live does not come up, fall back to the simulation so the page always works.
  setTimeout(() => {
    if (S().mode === "live" && S().conn !== "online") {
      S().say("Live sentinel unreachable: showing the offline simulation (no transactions).");
      setMode("sim");
    }
  }, 9000);
}
