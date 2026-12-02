/// <reference lib="webworker" />
/**
 * Simulation mode: two worlds with the SAME seed, stepped in lockstep.
 *   immune      -> rules engine + authority cap + quarantine (local only, no transactions)
 *   unprotected -> no immune response
 * The worm is a probabilistic model (no exploit code). Nothing here touches the chain.
 */
import { World, Rng } from "@opsonin/sim";
import { OfflineSentinel } from "@opsonin/sentinel";

type In =
  | { type: "start"; seed: number; robots: number; speed?: number }
  | { type: "compromise"; robot?: number }
  | { type: "release"; robots: number[] }
  | { type: "pause"; paused: boolean };

let immune: World, unprotected: World, sentinel: OfflineSentinel;
let timer: ReturnType<typeof setInterval> | undefined;
let paused = false;
/** Patient-zero picker, seeded from the world seed so a reload replays the same outbreak. */
let pick: Rng;

function start(seed: number, robots: number, speed = 1) {
  immune = new World({ seed, robots }, { immune: true });
  pick = new Rng(seed ^ 0x9e3779b9);
  unprotected = new World({ seed, robots }, { immune: false });
  sentinel = new OfflineSentinel(immune, {
    submitDelaySec: 1.2,
    onBatch: (b, proposals) => {
      postMessage({
        type: "batch", by: b.by, robots: b.ids,
        incidents: proposals.map((p) => ({ robot: p.robot, score: Number(p.score.toFixed(2)), hits: p.hits })),
      });
    },
  });
  const w = immune.cfg;
  postMessage({ type: "hello", fleet: { n: robots, cols: w.cols, rows: w.rows, spacing: w.spacing } });
  clearInterval(timer);
  let k = 0;
  timer = setInterval(() => {
    if (paused) return;
    for (let s = 0; s < speed; s++) {
      immune.step();
      sentinel.tick();
      unprotected.step();
      unprotected.drainTelemetry();
      k++;
    }
    // 20 Hz frames for both worlds (60 robots: ~1.5 KB per message)
    postMessage({
      type: "frame",
      immune: { pos: immune.pos.slice(), yaw: immune.yaw.slice(), state: immune.state.slice(), counts: immune.counts(), outbreak: immune.outbreak() },
      unprotected: { pos: unprotected.pos.slice(), yaw: unprotected.yaw.slice(), state: unprotected.state.slice(), counts: unprotected.counts(), outbreak: unprotected.outbreak() },
      sample: k % 10 < speed,
    });
  }, 1000 / immune.cfg.hz);
}

self.onmessage = (ev: MessageEvent<In>) => {
  const m = ev.data;
  if (m.type === "start") start(m.seed, m.robots, Math.max(1, Math.min(4, Math.round(m.speed ?? 1))));
  else if (m.type === "pause") paused = m.paused;
  else if (m.type === "compromise") {
    // Same patient zero in both worlds keeps the A/B comparison fair.
    let i = m.robot;
    if (i === undefined || immune.state[i] !== 0 || unprotected.state[i] !== 0) {
      const ok = [...Array(immune.n).keys()].filter((k) => immune.state[k] === 0 && unprotected.state[k] === 0);
      i = ok.length ? ok[pick.int(ok.length)] : undefined;
    }
    if (i === undefined) return postMessage({ type: "refused", reason: "no healthy robot left to compromise" });
    immune.compromise(i);
    unprotected.compromise(i);
    postMessage({ type: "compromised", robot: i });
  } else if (m.type === "release") {
    immune.release(m.robots);
    for (const r of m.robots) sentinel.rules.reset(r);
    postMessage({ type: "released", robots: m.robots });
  }
};
