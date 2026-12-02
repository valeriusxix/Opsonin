/**
 * The live shared fleet run by the sentinel service.
 * sim telemetry -> rules -> authority (mirror of the contract cap) -> real `quarantine` tx.
 * Robots are isolated optimistically on submit (pending) and confirmed when the receipt lands;
 * a failed tx reverts them. The chain is the source of truth: `sync()` reconciles from fleetState.
 */
import { World, S } from "@opsonin/sim";
import { RulesEngine, type Proposal } from "../rules.ts";
import { Authority } from "../authority.ts";
import { Chain, robotIdOf } from "./chain.ts";
import { writeIncident, reasonHashOf, type Incident } from "./report.ts";

export type LiveEvent =
  | { type: "batch"; id: number; by: "sentinel" | "owner"; robots: number[]; status: "pending" | "confirmed" | "failed"; tx?: string; reason?: string; reasonHash: string; incidents: Incident[]; t: number }
  | { type: "window"; remainingTxs: string; remainingValue: string; remainingBlocks: string; allowedTargets: string[]; live: boolean; opened?: string; t: number }
  | { type: "budget"; remaining: number; cap: number; overCap: number[]; t: number }
  | { type: "chain"; status: "online" | "degraded"; detail?: string; t: number }
  | { type: "synced"; released: number[]; quarantined: number[]; epoch: string; t: number }
  | { type: "compromised"; robot: number; t: number };

const CAP = 20;
const WINDOW_OPEN = { blocks: 17_280, maxTxs: 120, maxValueUqor: 12_000_000n };
const WINDOW_MIN = { minTxs: 2, minValueUqor: 300_000n, minBlocks: 120 };

export class LiveFleet {
  readonly world: World;
  readonly rules: RulesEngine;
  readonly authority = new Authority({ cap: CAP, windowSec: 65, batchSec: 2 });
  readonly ids: `0x${string}`[];
  private listeners = new Set<(e: LiveEvent) => void>();
  readonly recent: LiveEvent[] = [];
  private proposals = new Map<number, Proposal>();
  private batchSeq = 0;
  private timer?: NodeJS.Timeout;
  lastCompromiseAt = -Infinity;
  private readonly releaseUrl: string;
  private readonly internalToken: string;
  chainStatus: "online" | "degraded" = "online";
  lastWindow?: LiveEvent;

  private escalating = false;
  private lastBudgetEmit = 0;

  constructor(private readonly chain: Chain, cfg: { robots: number; seed: number; fleetId: string; releaseUrl: string; internalToken: string }) {
    this.releaseUrl = cfg.releaseUrl;
    this.internalToken = cfg.internalToken;
    this.world = new World({ robots: cfg.robots, seed: cfg.seed }, { immune: true });
    this.rules = new RulesEngine(undefined, this.world.cfg.hz);
    this.ids = Array.from({ length: cfg.robots }, (_, i) => robotIdOf(cfg.fleetId, i));
  }

  on(fn: (e: LiveEvent) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  private emit(e: LiveEvent) {
    if (e.type === "window") this.lastWindow = e;
    else { this.recent.push(e); if (this.recent.length > 60) this.recent.shift(); }
    for (const l of this.listeners) l(e);
  }

  get nowSec() { return this.world.tick / this.world.cfg.hz; }

  async start() {
    await this.sync();
    await this.chain.serial(() => this.refreshWindow()).catch((e) => this.degrade(String(e)));
    this.timer = setInterval(() => this.tick(), 1000 / this.world.cfg.hz);
    setInterval(() => this.sync().catch((e) => this.degrade(String(e))), 8000);
    setInterval(() => this.chain.serial(() => this.refreshWindow()).catch((e) => this.degrade(String(e))), 60_000);
  }

  stop() { clearInterval(this.timer); }

  private degrade(detail: string) {
    this.chainStatus = "degraded";
    this.emit({ type: "chain", status: "degraded", detail: detail.slice(0, 200), t: this.nowSec });
  }

  private tick() {
    this.world.step();
    for (const p of this.rules.ingest(this.world.drainTelemetry())) {
      if (this.world.isolated(p.robot)) continue;
      this.proposals.set(p.robot, p);
      this.authority.propose(p.robot);
    }
    const b = this.authority.flush(this.nowSec);
    if (b) void this.submit(b.ids);
    if (this.authority.overCap.size && Date.now() - this.lastBudgetEmit > 1000) { this.lastBudgetEmit = Date.now(); this.emitBudget(); }
    if (this.authority.overCapWaitSec(this.nowSec) >= 4) void this.escalate();
    if (this.world.tick % (this.world.cfg.hz * 5) === 0) for (const i of this.world.repairLost(60)) this.rules.reset(i);
  }

  private emitBudget() {
    this.emit({ type: "budget", remaining: Math.max(0, this.authority.remaining(this.nowSec)), cap: CAP, overCap: [...this.authority.overCap], t: this.nowSec });
  }

  /** Visitor action: compromise a robot (rate-limited by the caller). */
  compromise(robot?: number): number | null {
    let i = robot;
    if (i === undefined || !Number.isInteger(i) || i < 0 || i >= this.world.n || this.world.state[i] !== S.Healthy) {
      const healthy = [...Array(this.world.n).keys()].filter((k) => this.world.state[k] === S.Healthy);
      if (!healthy.length) return null;
      i = healthy[Math.floor(Math.random() * healthy.length)]!;
    }
    if (!this.world.compromise(i)) return null;
    this.lastCompromiseAt = Date.now();
    this.emit({ type: "compromised", robot: i, t: this.nowSec });
    return i;
  }

  quarantinedCount() {
    let n = 0;
    for (let i = 0; i < this.world.n; i++) if (this.world.isolated(i)) n++;
    return n;
  }

  infectedCount() {
    let n = 0;
    for (let i = 0; i < this.world.n; i++) if (this.world.infected(i)) n++;
    return n;
  }

  private async submit(robots: number[]) {
    const incidents = robots.map((r) => writeIncident(this.proposals.get(r) ?? { robot: r, score: 0, hits: {}, t: this.world.tick }));
    const reasonHash = reasonHashOf(incidents);
    const id = ++this.batchSeq;
    this.world.markPending(robots);
    this.emit({ type: "batch", id, by: "sentinel", robots, status: "pending", reasonHash, incidents, t: this.nowSec });
    this.emitBudget();
    const fail = (reason: string, tx?: string) => {
      this.world.revertPending(robots);
      for (const r of robots) this.rules.reset(r);
      this.emit({ type: "batch", id, by: "sentinel", robots, status: "failed", reason, ...(tx ? { tx } : {}), reasonHash, incidents, t: this.nowSec });
    };
    try {
      await this.chain.serial(async () => {
        await this.refreshWindow();
        const r = await this.chain.call("quarantine", [robots.map((i) => this.ids[i]!), reasonHash]);
        if (!r.ok) return fail(r.reason);
        this.emit({ type: "batch", id, by: "sentinel", robots, status: "pending", tx: r.hash, reasonHash, incidents, t: this.nowSec });
        const rc = await r.receipt;
        if (rc.status !== "success") return fail("reverted", r.hash);
        this.world.quarantine(robots);
        this.chainStatus = "online";
        this.emit({ type: "batch", id, by: "sentinel", robots, status: "confirmed", tx: r.hash, reasonHash, incidents, t: this.nowSec });
      });
    } catch (e) {
      fail(`error:${String((e as Error).message ?? e).slice(0, 160)}`);
      this.degrade(String(e));
    }
  }

  /**
   * The sentinel cap binds: ask the owner's release service (separate host, owner key) to quarantine the rest.
   * Restrict-only, so the owner's classical key suffices; authenticated with an internal token.
   */
  private async escalate() {
    if (this.escalating || !this.releaseUrl || !this.internalToken) return;
    const robots = this.authority.drainForOwner().filter((i) => !this.world.isolated(i)).slice(0, 20);
    if (!robots.length) return;
    this.escalating = true;
    const incidents = robots.map((r) => writeIncident(this.proposals.get(r) ?? { robot: r, score: 0, hits: {}, t: this.world.tick }));
    const reasonHash = reasonHashOf(incidents);
    const id = ++this.batchSeq;
    this.world.markPending(robots);
    this.emit({ type: "batch", id, by: "owner", robots, status: "pending", reasonHash, incidents, t: this.nowSec });
    try {
      const res = await fetch(this.releaseUrl + "/escalate", { method: "POST", headers: { "content-type": "application/json", "x-internal-token": this.internalToken }, body: JSON.stringify({ robots }) });
      const j = (await res.json()) as { ok?: boolean; tx?: string; reason?: string };
      if (j.ok && j.tx) {
        this.world.quarantine(robots);
        this.emit({ type: "batch", id, by: "owner", robots, status: "confirmed", tx: j.tx, reasonHash, incidents, t: this.nowSec });
      } else throw new Error(j.reason ?? "escalation refused");
    } catch (e) {
      this.world.revertPending(robots);
      for (const r of robots) this.rules.reset(r);
      this.emit({ type: "batch", id, by: "owner", robots, status: "failed", reason: String((e as Error).message ?? e).slice(0, 120), reasonHash, incidents, t: this.nowSec });
    } finally {
      this.escalating = false;
    }
  }

  /** Must run inside chain.serial or when no EVM tx is in flight (opening a window moves the nonce). */
  private async refreshWindow() {
    const { opened, window: w } = await this.chain.ensureWindow({ ...WINDOW_MIN, open: WINDOW_OPEN });
    this.emit({
      type: "window", remainingTxs: w.remainingTxs.toString(), remainingValue: w.remainingValue.toString(), remainingBlocks: w.remainingBlocks.toString(),
      allowedTargets: w.allowedTargets, live: w.live, ...(opened ? { opened } : {}), t: this.nowSec,
    });
  }

  /** Reconcile the world with on-chain quarantine state (releases come from the owner's release service). */
  async sync() {
    const [epoch, , q] = await this.chain.read<[bigint, boolean[], boolean[]]>("fleetState", [this.ids]);
    const released: number[] = [], quarantined: number[] = [];
    for (let i = 0; i < this.world.n; i++) {
      const s = this.world.state[i];
      if (!q[i] && s === S.Quarantined) { this.world.release([i]); this.rules.reset(i); released.push(i); }
      else if (q[i] && !this.world.isolated(i)) { this.world.quarantine([i]); quarantined.push(i); }
    }
    if (this.chainStatus === "degraded") { this.chainStatus = "online"; this.emit({ type: "chain", status: "online", t: this.nowSec }); }
    if (released.length || quarantined.length) this.emit({ type: "synced", released, quarantined, epoch: epoch.toString(), t: this.nowSec });
  }

  /** Compact frame for renderers: base64 Float32 positions (x,z), Uint8 states. */
  frame() {
    const w = this.world;
    return {
      type: "frame" as const,
      t: this.nowSec,
      pos: Buffer.from(w.pos.buffer, w.pos.byteOffset, w.pos.byteLength).toString("base64"),
      yaw: Buffer.from(w.yaw.buffer, w.yaw.byteOffset, w.yaw.byteLength).toString("base64"),
      state: Buffer.from(w.state).toString("base64"),
      counts: w.counts(),
      outbreak: w.outbreak(),
    };
  }
}
