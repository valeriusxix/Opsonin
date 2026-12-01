/**
 * Release service: holds ONLY the owner key, on a separate host from the sentinel.
 *  - release: owner ML-DSA-87 signs FleetRegistry.releaseMessage(ids, deadline) -> tx (verified on chain by pqcVerify)
 *  - attack:  "stolen classical owner key" tries a release with a non-owner ML-DSA signature. Run as eth_call
 *             from the owner's address, so the chain's refusal is shown without burning a window slot.
 *  - escalate: owner quarantines past the sentinel cap (restrict-only, classical key is enough)
 *  - auto-heal: periodic owner release of quarantined live robots, so the shared demo fleet recovers.
 */
import { pqcSign, generatePqcKeypair } from "@qorechain/sdk";
import { hexToBytes, toHex, keccak256, stringToBytes } from "viem";
import { Chain, robotIdOf, revertName } from "./chain.ts";
import type { Config } from "./config.ts";

const WINDOW_OPEN = { blocks: 17_280, maxTxs: 60, maxValueUqor: 8_000_000n };
const WINDOW_MIN = { minTxs: 1, minValueUqor: 400_000n, minBlocks: 120 };

export class ReleaseService {
  private lastAction = new Map<string, number>();
  readonly history: Array<Record<string, unknown>> = [];

  constructor(private readonly chain: Chain, private readonly cfg: Config) {}

  private ids(robots: number[]) {
    return robots.map((i) => robotIdOf(this.cfg.fleetId, i));
  }

  /** Validate a robot list from the public internet. */
  parseRobots(x: unknown): number[] | null {
    if (!Array.isArray(x) || x.length === 0 || x.length > 20) return null;
    const out = [...new Set(x)];
    return out.every((i) => Number.isInteger(i) && i >= 0 && i < this.cfg.robots) ? (out as number[]) : null;
  }

  private rateLimited(action: string, minGapMs: number) {
    const now = Date.now();
    if (now - (this.lastAction.get(action) ?? 0) < minGapMs) return true;
    this.lastAction.set(action, now);
    return false;
  }

  private async quarantinedOnly(robots: number[]) {
    const [, , q] = await this.chain.read<[bigint, boolean[], boolean[]]>("fleetState", [this.ids(robots)]);
    return robots.filter((_, k) => q[k]);
  }

  private record(e: Record<string, unknown>) {
    this.history.unshift({ ...e, at: new Date().toISOString() });
    this.history.length = Math.min(this.history.length, 30);
    return e;
  }

  async release(robots: number[], by: "owner" | "auto-heal" = "owner") {
    if (by === "owner" && this.rateLimited("release", 6000)) return { ok: false, status: 429, reason: "rate-limited" };
    return this.chain.serial(async () => {
      const targets = await this.quarantinedOnly(robots);
      if (!targets.length) return { ok: false, status: 409, reason: "none-quarantined" };
      await this.chain.ensureWindow({ ...WINDOW_MIN, open: WINDOW_OPEN });
      const block = await this.chain.pub.getBlock();
      const deadline = block.timestamp + 600n;
      const ids = this.ids(targets);
      const message = await this.chain.read<`0x${string}`>("releaseMessage", [ids, deadline]);
      const sig = pqcSign(this.chain.acct.pqc.secretKey, hexToBytes(message)); // ML-DSA-87 over the raw bytes
      const r = await this.chain.call("release", [ids, deadline, toHex(sig)]);
      if (!r.ok) return { ok: false, status: 502, reason: r.reason };
      const rc = await r.receipt;
      return this.record({ ok: rc.status === "success", status: 200, by, robots: targets, tx: r.hash, sigBytes: sig.length, messageBytes: (message.length - 2) / 2 });
    });
  }

  /** The thief has the owner's CLASSICAL key but not its ML-DSA key: the chain still refuses. */
  async attack(robots: number[]) {
    if (this.rateLimited("attack", 3000)) return { ok: false, status: 429, reason: "rate-limited" };
    const ids = this.ids(robots);
    const block = await this.chain.pub.getBlock();
    const deadline = block.timestamp + 600n;
    const message = await this.chain.read<`0x${string}`>("releaseMessage", [ids, deadline]);
    const thiefKey = generatePqcKeypair(); // any ML-DSA key that is not the owner's registered key
    const forged = pqcSign(thiefKey.secretKey, hexToBytes(message));
    try {
      await this.chain.pub.simulateContract({
        address: this.cfg.registry, abi: (await import("./chain.ts")).registryAbi, functionName: "release",
        args: [ids, deadline, toHex(forged)], account: this.chain.address,
      });
      return { ok: false, status: 500, reason: "UNEXPECTED: forged release was accepted" };
    } catch (e) {
      return this.record({ ok: true, status: 200, by: "attacker", refused: true, revert: revertName(e), robots, mode: "eth_call from the owner's address (classical key) with a non-owner ML-DSA-87 signature" });
    }
  }

  async escalate(robots: number[]) {
    if (this.rateLimited("escalate", 4000)) return { ok: false, status: 429, reason: "rate-limited" };
    return this.chain.serial(async () => {
      await this.chain.ensureWindow({ ...WINDOW_MIN, open: WINDOW_OPEN });
      const r = await this.chain.call("ownerQuarantine", [this.ids(robots), keccak256(stringToBytes(`owner-escalation:${robots.join(",")}`))]);
      if (!r.ok) return { ok: false, status: 502, reason: r.reason };
      const rc = await r.receipt;
      return this.record({ ok: rc.status === "success", status: 200, by: "owner-escalation", robots, tx: r.hash });
    });
  }

  /**
   * Keep the shared demo fleet alive: release robots that have stayed quarantined for `minAgeMs`.
   * The delay leaves every visitor time to try the stolen key and the PQ release themselves.
   */
  startAutoHeal(everyMs = 30_000, minAgeMs = 180_000) {
    const firstSeen = new Map<number, number>();
    setInterval(async () => {
      try {
        const all = [...Array(this.cfg.robots).keys()];
        const q = new Set(await this.quarantinedOnly(all));
        const now = Date.now();
        for (const i of [...firstSeen.keys()]) if (!q.has(i)) firstSeen.delete(i);
        for (const i of q) if (!firstSeen.has(i)) firstSeen.set(i, now);
        const due = [...q].filter((i) => now - firstSeen.get(i)! >= minAgeMs).slice(0, 20);
        if (due.length) await this.release(due, "auto-heal");
      } catch (e) {
        console.error("auto-heal failed:", String(e).slice(0, 200));
      }
    }, everyMs);
  }
}
