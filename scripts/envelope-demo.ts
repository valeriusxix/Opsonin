/**
 * Authenticated messaging, end to end, with real ML-DSA-87 signatures.
 *
 * A fleet operator signs command envelopes (@opsonin/envelope). A robot gateway verifies each one,
 * fail closed, against a quarantine cache it reads from the live FleetRegistry on qorechain-diana
 * (`fleetState`, read-only: no key, no tx). Rejections map to the sentinel's rules R1-R3.
 *
 *   npx tsx envelope-demo.ts            (from scripts/)
 *   npx tsx envelope-demo.ts --offline  (no network: empty quarantine cache, robot 0 marked quarantined locally)
 *
 * The demo's simulated robots model these outcomes as telemetry; this script runs the real verifier.
 */
import { keccak256, stringToBytes, type Hex } from "viem";
import { build, sign, verify, keygen, MemoryNonceStore, RULE_OF, type Envelope, type QuarantineCache, type VerifyContext } from "@opsonin/envelope";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const dep = JSON.parse(readFileSync(resolve(import.meta.dirname, "../deployments/qorechain-diana.json"), "utf8"));
const FLEET = dep.fleetId as string;
const N = dep.robots as number; // every enrolled robot (the live demo uses the first 60)
const label = (i: number) => `R-${String(i).padStart(3, "0")}`;
const robotId = (i: number) => keccak256(stringToBytes(`opsonin:${FLEET}:r-${String(i).padStart(3, "0")}`));
const offline = process.argv.includes("--offline");

async function quarantineCache(): Promise<{ cache: QuarantineCache; source: string; quarantined: number[] }> {
  const now = Math.floor(Date.now() / 1000);
  if (offline) return { cache: { epoch: 0, fetchedAt: now, quarantined: new Set([robotId(0)]) }, source: "offline (robot R-000 marked quarantined locally)", quarantined: [0] };
  const { pub } = await import("./lib/evm.ts");
  const abi = [{ type: "function", name: "fleetState", stateMutability: "view", inputs: [{ name: "ids", type: "bytes32[]" }], outputs: [{ name: "currentEpoch", type: "uint64" }, { name: "enrolled", type: "bool[]" }, { name: "quarantined", type: "bool[]" }] }] as const;
  const ids = Array.from({ length: N }, (_, i) => robotId(i)) as Hex[];
  const [epoch, , q] = await pub.readContract({ address: dep.FleetRegistry as Hex, abi, functionName: "fleetState", args: [ids] });
  const quarantined = q.flatMap((x, i) => (x ? [i] : []));
  return {
    cache: { epoch: Number(epoch), fetchedAt: now, quarantined: new Set(quarantined.map(robotId)) },
    source: `FleetRegistry ${dep.FleetRegistry}.fleetState on qorechain-diana`,
    quarantined,
  };
}

const operator = keygen(); // the fleet operator's ML-DSA-87 key (fresh for the demo)
const thief = keygen(); // any key the gateway does not trust

const { cache, source, quarantined } = await quarantineCache();
console.log(`quarantine cache: ${source}`);
console.log(`  epoch ${cache.epoch}, ${quarantined.length} of ${N} robots quarantined${quarantined.length ? ` (${quarantined.slice(0, 8).map(label).join(" ")}${quarantined.length > 8 ? " …" : ""})` : ""}\n`);

const healthy = [...Array(N).keys()].find((i) => !quarantined.includes(i))!;
const nonces = new MemoryNonceStore();
const ctxFor = (robot: number, over: Partial<VerifyContext> = {}): VerifyContext => ({
  trustedIssuers: new Map([["fleet-operator", operator.publicKey]]),
  issuerScopes: new Map([["fleet-operator", ["nav", "stop"]]]),
  nonces,
  cache,
  fleetId: FLEET,
  robotId: robotId(robot),
  now: Math.floor(Date.now() / 1000),
  ...over,
});
const envFor = (robot: number, cmd: string, over: { key?: Uint8Array; scope?: string[]; ttl?: number; now?: number } = {}): Envelope =>
  sign(build({ fleetId: FLEET, robotId: robotId(robot), cmd, params: cmd.startsWith("nav") ? { x: 12, y: 4 } : {}, scope: over.scope ?? ["nav", "stop"], issuer: "fleet-operator", now: over.now ?? Math.floor(Date.now() / 1000), ttl: over.ttl ?? 10 }), over.key ?? operator.secretKey);

let pass = 0, fail = 0;
function check(name: string, robot: number, env: unknown, expect: string, ctx = ctxFor(robot)) {
  const v = verify(env, ctx);
  const got = v.ok ? (v.viaStopRule ? "ACCEPT (stop rule)" : "ACCEPT") : `REFUSE ${v.reason} -> ${RULE_OF[v.reason]}`;
  const ok = got.startsWith(expect);
  ok ? pass++ : fail++;
  console.log(`${ok ? "✓" : "✗"} ${label(robot).padEnd(6)} ${name.padEnd(46)} ${got}`);
}

const sigBytes = envFor(healthy, "nav.goto").sig.length / 2; // hex
console.log(`ML-DSA-87 envelope signature: ${sigBytes} bytes, public key ${operator.publicKey.length} bytes\n`);

const good = envFor(healthy, "nav.goto");
check("operator nav.goto, fresh", healthy, good, "ACCEPT");
check("same envelope again (replay)", healthy, good, "REFUSE replay");
check("nav.goto signed by an untrusted key", healthy, envFor(healthy, "nav.goto", { key: thief.secretKey }), "REFUSE bad_signature");
const tampered = { ...envFor(healthy, "nav.goto"), params: { x: 99, y: 4 } };
check("params changed after signing", healthy, tampered, "REFUSE bad_signature");
check("arm.grip (outside the operator's scope)", healthy, envFor(healthy, "arm.grip", { scope: ["arm"] }), "REFUSE scope_violation");
check("nav.goto that expired 60 s ago", healthy, envFor(healthy, "nav.goto", { now: Math.floor(Date.now() / 1000) - 70 }), "REFUSE expired");
check("nav.goto addressed to another robot", healthy, envFor((healthy + 1) % N, "nav.goto"), "REFUSE wrong_target");
const q = quarantined[0];
if (q !== undefined) {
  check("nav.goto to a QUARANTINED robot", q, envFor(q, "nav.goto"), "REFUSE quarantined");
  check("stop to the same quarantined robot", q, envFor(q, "stop"), "ACCEPT (stop rule)");
} else {
  console.log(`- no robot is quarantined on chain right now; run during an outbreak (or with --offline) for the quarantine cases`);
}
const stale = ctxFor(healthy, { cache: { ...cache, fetchedAt: cache.fetchedAt - 120 } });
check("nav.goto with a 2-minute-old cache", healthy, envFor(healthy, "nav.goto"), "REFUSE stale_cache", stale);
check("stop with a 2-minute-old cache", healthy, envFor(healthy, "stop"), "ACCEPT (stop rule)", ctxFor(healthy, { cache: { ...cache, fetchedAt: cache.fetchedAt - 120 } }));

console.log(`\n${pass} as expected, ${fail} unexpected`);
process.exit(fail ? 1 : 0);
