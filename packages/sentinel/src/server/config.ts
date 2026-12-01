/** Service configuration. Secrets come from env only (Railway variables or a local .env); never logged. */
import { NETWORKS } from "@qorechain/sdk";

const t = NETWORKS.testnet;
const env = (k: string, d?: string) => {
  const v = process.env[k];
  if (v === undefined || v === "") {
    if (d === undefined) throw new Error(`missing env ${k}`);
    return d;
  }
  return v;
};

export type Role = "sentinel" | "release";

export function loadConfig() {
  const role = env("ROLE", "sentinel") as Role;
  if (role !== "sentinel" && role !== "release") throw new Error(`bad ROLE ${role}`);
  return {
    role,
    port: Number(env("PORT", role === "sentinel" ? "8787" : "8788")),
    chainId: env("QORE_CHAIN_ID", t.chainId),
    evmChainId: Number(env("QORE_EVM_CHAIN_ID", String(t.evmChainId))),
    rest: env("QORE_REST", t.endpoints.rest),
    rpc: env("QORE_COSMOS_RPC", t.endpoints.rpc),
    evmRpc: env("QORE_EVM_RPC", t.endpoints.evmRpc),
    explorer: env("EXPLORER_URL", "https://explore.qore.network"),
    registry: env("FLEET_REGISTRY_ADDRESS") as `0x${string}`,
    fleetId: env("FLEET_ID", "fleet-1"),
    robots: Number(env("LIVE_ROBOTS", "60")),
    seed: Number(env("LIVE_SEED", "1")),
    /** Comma-separated browser origins allowed to connect; "*" for local dev only. */
    allowedOrigins: env("ALLOWED_ORIGINS", "*").split(",").map((s) => s.trim()),
    /** The signing key for this role. Sentinel service: SENTINEL_MNEMONIC. Release service: OWNER_MNEMONIC. */
    mnemonic: role === "sentinel" ? env("SENTINEL_MNEMONIC") : env("OWNER_MNEMONIC"),
    /** Release service URL the sentinel advertises to browsers (public, not secret). */
    releaseUrl: env("RELEASE_URL", ""),
    anthropicKey: process.env.ANTHROPIC_API_KEY || "",
    /** Shared secret for sentinel -> release-service escalation calls (server to server). */
    internalToken: process.env.INTERNAL_TOKEN || "",
  } as const;
}
export type Config = ReturnType<typeof loadConfig>;
