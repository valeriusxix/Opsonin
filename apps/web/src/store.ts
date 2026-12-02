import { create } from "zustand";

/** Hot per-frame data lives outside React; the scene reads it in useFrame. */
export const frame = {
  n: 0,
  pos: new Float32Array(0) as Float32Array,
  prevPos: new Float32Array(0) as Float32Array,
  yaw: new Float32Array(0) as Float32Array,
  state: new Uint8Array(0) as Uint8Array,
  /** performance.now() when the latest frame arrived, and the interval to the previous one. */
  at: 0,
  dt: 100,
  /** Per-robot time (performance.now) the robot entered its current visual state. */
  since: new Float64Array(0),
  /** Antibody launches: robot index -> launch time. */
  antibodies: [] as Array<{ robot: number; at: number }>,
};

export function ingestFrame(pos: Float32Array, yaw: Float32Array, state: Uint8Array) {
  const now = performance.now();
  if (frame.n !== state.length) {
    frame.n = state.length;
    frame.prevPos = new Float32Array(pos);
    frame.since = new Float64Array(state.length).fill(now);
    frame.state = new Uint8Array(state.length);
  } else {
    frame.prevPos = frame.pos;
  }
  for (let i = 0; i < state.length; i++) if (frame.state[i] !== state[i]) frame.since[i] = now;
  frame.state = state;
  frame.pos = pos;
  frame.yaw = yaw;
  frame.dt = Math.min(250, Math.max(16, now - frame.at));
  frame.at = now;
}

export function launchAntibodies(robots: number[]) {
  const now = performance.now();
  for (const r of robots) frame.antibodies.push({ robot: r, at: now });
  if (frame.antibodies.length > 120) frame.antibodies.splice(0, frame.antibodies.length - 120);
}

export type Counts = { t: number; healthy: number; infected: number; quarantined: number; lost: number; operational: number };
export type Incident = { robot: number; label: string; score: number; hits: Record<string, number>; text: string };
export type TxEntry = {
  key: string;
  kind: "quarantine" | "release" | "escalation" | "attack" | "local";
  robots: number[];
  status: "pending" | "confirmed" | "failed" | "refused" | "local";
  tx?: string;
  note?: string;
  at: number;
};
export type Outbreak = { sec: number; contained: boolean } | null;
export type WindowState = { remainingTxs: string; remainingValue: string; remainingBlocks: string; allowedTargets: string[]; live: boolean; opened?: string };

type Store = {
  mode: "live" | "sim" | "replay";
  view: "immune" | "unprotected";
  conn: "connecting" | "online" | "offline";
  chain: "online" | "degraded" | "n/a";
  fleet: { n: number; cols: number; rows: number; spacing: number } | null;
  releaseUrl: string;
  registry: string;
  sentinelAddr: string;
  counts: Counts | null;
  outbreak: Outbreak;
  /** Offline replay: when the recording was made (ISO). */
  replayAt: string | null;
  history: { immune: number[]; unprotected: number[] };
  incidents: Incident[];
  txs: TxEntry[];
  window: WindowState | null;
  budget: { remaining: number; cap: number; overCap: number[] } | null;
  selected: number | null;
  toast: string | null;
  lowPower: boolean;
  sheet: "peek" | "half" | "full";
  set: (p: Partial<Store>) => void;
  pushTx: (e: TxEntry) => void;
  upsertTx: (key: string, p: Partial<TxEntry>) => void;
  pushIncidents: (xs: Incident[]) => void;
  pushHistory: (immune: number, unprotected?: number) => void;
  say: (msg: string) => void;
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<Store>((set, get) => ({
  mode: "live",
  view: "immune",
  conn: "connecting",
  chain: "n/a",
  fleet: null,
  releaseUrl: "",
  registry: "",
  sentinelAddr: "",
  counts: null,
  outbreak: null,
  replayAt: null,
  history: { immune: [], unprotected: [] },
  incidents: [],
  txs: [],
  window: null,
  budget: null,
  selected: null,
  toast: null,
  lowPower: false,
  sheet: "peek",
  set: (p) => set(p),
  pushTx: (e) => set({ txs: [e, ...get().txs].slice(0, 40) }),
  upsertTx: (key, p) => {
    const txs = get().txs;
    const i = txs.findIndex((t) => t.key === key);
    if (i < 0) return;
    const next = [...txs];
    next[i] = { ...next[i]!, ...p };
    set({ txs: next });
  },
  pushIncidents: (xs) => set({ incidents: [...xs, ...get().incidents].slice(0, 30) }),
  pushHistory: (immune, unprotected) => {
    const h = get().history;
    const cap = 180;
    set({
      history: {
        immune: [...h.immune, immune].slice(-cap),
        unprotected: unprotected === undefined ? h.unprotected : [...h.unprotected, unprotected].slice(-cap),
      },
    });
  },
  say: (msg) => {
    clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 4500);
  },
}));
