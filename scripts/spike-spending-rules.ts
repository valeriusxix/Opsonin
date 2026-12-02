/**
 * Spike: smart-account spending rules as a second leash on the sentinel (AI-Agents rubric line).
 *
 * The SENTINEL account links a fresh "agent" key (secp256k1, by its 20-byte address) through the
 * account-abstraction authenticator lane, in ONE hybrid-signed tx:
 *   MsgUpdateSpendingRules  rule: only FleetRegistry.quarantine(bytes32[],bytes32) may be called,
 *                           per-execution outflow <= 1 uqor, daily outflow <= 1 uqor
 *   MsgRegisterAuthenticator permission "evm", 24 h session, possession-proven (EIP-191)
 * Then the agent key acts for the sentinel through MsgExecuteEVM (relayed and paid by RELAYER):
 *   1. quarantine(R-299)            -> allowed: runs FROM the sentinel's EVM address, so onlySentinel passes
 *   2. setCap(...) on the registry  -> refused by the rule (selector not allowed)
 *   3. send 0.5 QOR to the relayer  -> refused by the rule (outflow over the limit)
 * R-299 is enrolled but outside the 60-robot live demo, so the shared demo fleet is untouched.
 *
 *   npx tsx spike-spending-rules.ts          (from scripts/; needs SENTINEL_MNEMONIC and RELAYER_MNEMONIC)
 * The agent's private key is written to keys/agent-sentinel.json (git-ignored) so the spike can be re-run.
 */
import {
  linkAuthenticatorMsgs, signAuthenticatorLinkEip191, buildMetaMaskExecuteEvm, resolveEvmAuthDigestVersion,
  fetchAuthNonce, fetchSpendingRules, fetchAuthenticators, EthNativeSigner, type EncodeObject,
} from "@qorechain/sdk";
import { encodeFunctionData, keccak256, stringToBytes, hexToBytes, parseAbi, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadAccount } from "./lib/accounts.ts";
import { chain } from "./lib/chain.ts";
import { accountSeq, fee, getTransport, getJson } from "./lib/native.ts";
import { pub } from "./lib/evm.ts";

const dep = JSON.parse(readFileSync(resolve(import.meta.dirname, "../deployments/qorechain-diana.json"), "utf8"));
const REGISTRY = dep.FleetRegistry as Hex;
const abi = parseAbi([
  "function quarantine(bytes32[] ids, bytes32 reasonHash)",
  "function setCap(uint32 maxPerWindow, uint32 windowBlocks, uint64 deadline, bytes pqSig)",
  "function isQuarantined(bytes32 id) view returns (bool)",
]);
const QUARANTINE_SELECTOR = encodeFunctionData({ abi, functionName: "quarantine", args: [[], "0x" + "00".repeat(32) as Hex] }).slice(0, 10);
const robotId = (i: number) => keccak256(stringToBytes(`opsonin:${dep.fleetId}:r-${String(i).padStart(3, "0")}`));
const TARGET_ROBOT = 299;

const sentinel = await loadAccount("SENTINEL");
const relayer = await loadAccount("RELAYER");
const keyFile = resolve(import.meta.dirname, "../keys/agent-sentinel.json");
if (!existsSync(keyFile)) { mkdirSync(resolve(keyFile, ".."), { recursive: true }); writeFileSync(keyFile, JSON.stringify({ privateKey: generatePrivateKey() })); }
const agent = privateKeyToAccount(JSON.parse(readFileSync(keyFile, "utf8")).privateKey as Hex);
console.log(`sentinel ${sentinel.cosmos} / ${sentinel.evm}\nrelayer  ${relayer.cosmos}\nagent key (secp256k1, linked by address) ${agent.address}\n`);

async function send(who: typeof sentinel, messages: EncodeObject[], gas: number) {
  const seq = await accountSeq(who.cosmos);
  const signer = new EthNativeSigner(who, { signMode: "hybrid", rest: chain.rest });
  const r = await signer.signAndBroadcast(await getTransport(), { chainId: chain.chainId, accountNumber: seq!.accountNumber, sequence: seq!.sequence, messages, fee: fee(gas) });
  await new Promise((s) => setTimeout(s, 3000));
  const tx = await getJson<any>(`/cosmos/tx/v1beta1/txs/${r.transactionHash}`).catch(() => null);
  return { hash: r.transactionHash, code: r.code, rawLog: r.rawLog, events: (tx?.tx_response?.events ?? []) as Array<{ type: string; attributes: Array<{ key: string; value: string }> }> };
}
const attr = (ev: { attributes: Array<{ key: string; value: string }> }, k: string) => ev.attributes.find((a) => a.key === k)?.value;

// ---------------------------------------------------------------- 1. link the agent key with a rule
const auths = await fetchAuthenticators({ rest: chain.rest, address: sentinel.cosmos }).catch(() => []);
const linked = auths.find((a) => !a.revoked && a.pubkeyHex.toLowerCase() === agent.address.slice(2).toLowerCase() && Number(a.expiryUnix) > Date.now() / 1000 + 600);
if (!linked) {
  const proof = signAuthenticatorLinkEip191({ chainId: chain.chainId, account: sentinel.cosmos, privateKey: JSON.parse(readFileSync(keyFile, "utf8")).privateKey });
  const msgs = linkAuthenticatorMsgs({
    owner: sentinel.cosmos,
    chainId: chain.chainId,
    scheme: "secp256k1",
    pubkey: proof.pubkey,
    possessionProof: proof.possessionProof,
    permissions: ["evm"],
    expiryUnix: BigInt(Math.floor(Date.now() / 1000) + 86_000),
    label: "opsonin-sentinel-agent",
    spendingRule: {
      id: "sentinel-agent-leash",
      enabled: true,
      perTxLimit: 1n,
      dailyLimit: 1n,
      allowedDenoms: [chain.denom],
      allowedEvmCalls: [`${REGISTRY.toLowerCase()}/${QUARANTINE_SELECTOR}`],
    },
  });
  const r = await send(sentinel, msgs, 600_000);
  console.log(`link tx ${r.hash} code ${r.code}${r.code ? ` ${r.rawLog}` : ""}  [MsgUpdateSpendingRules + MsgRegisterAuthenticator, hybrid-signed by the sentinel]`);
  if (r.code) process.exit(1);
} else console.log(`agent key already linked (expires ${new Date(Number(linked.expiryUnix) * 1000).toISOString()})`);

const rules = await fetchSpendingRules({ rest: chain.rest, address: sentinel.cosmos });
console.log("\nspending rules on the sentinel account:", JSON.stringify(rules, (_, v) => (typeof v === "bigint" ? v.toString() : v), 1).replace(/\n\s*/g, " "));
const now = await fetchAuthenticators({ rest: chain.rest, address: sentinel.cosmos });
console.log("authenticators:", JSON.stringify(now, (_, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 600), "\n");

// ---------------------------------------------------------------- 2. act through the agent key
const digestVersion = await resolveEvmAuthDigestVersion({ rest: chain.rest });
const provider = { request: async ({ method, params }: { method: string; params: unknown[] }) => {
  if (method !== "personal_sign") throw new Error(`unsupported ${method}`);
  return agent.signMessage({ message: { raw: hexToBytes(params[0] as Hex) } });
} };
async function execute(label: string, call: { to: string; value?: string; data?: Hex; gasLimit: number }) {
  const { nonce } = await fetchAuthNonce({ rest: chain.rest, address: sentinel.cosmos, pubkey: agent.address });
  const m = await buildMetaMaskExecuteEvm({
    provider, address: agent.address, relayer: relayer.cosmos, chainId: chain.chainId, account: sentinel.cosmos,
    to: call.to, value: call.value ?? "0", data: call.data ? hexToBytes(call.data) : new Uint8Array(), gasLimit: call.gasLimit, nonce, digestVersion,
  });
  const r = await send(relayer, [m], 900_000);
  const failed = r.events.find((e) => e.type === "abstractaccount_execution_failed");
  const evmLogs = r.events.filter((e) => e.type === "tx_log" || e.type === "ethereum_tx").length;
  console.log(`${label}\n  tx ${r.hash} code ${r.code} -> ${r.code ? `REJECTED ${r.rawLog?.slice(0, 200)}` : failed ? `REFUSED by the rule: ${attr(failed, "reason")}` : `EXECUTED (evm events ${evmLogs})`}  (agent nonce ${nonce})`);
  return { ...r, failed };
}

const id = robotId(TARGET_ROBOT);
const before = await pub.readContract({ address: REGISTRY, abi, functionName: "isQuarantined", args: [id] });
await execute(`1. agent -> FleetRegistry.quarantine([R-${TARGET_ROBOT}]) (allowed call)`, {
  to: REGISTRY, data: encodeFunctionData({ abi, functionName: "quarantine", args: [[id], keccak256(stringToBytes("spending-rules spike: agent key"))] }), gasLimit: 200_000,
});
const after = await pub.readContract({ address: REGISTRY, abi, functionName: "isQuarantined", args: [id] });
console.log(`  R-${TARGET_ROBOT} isQuarantined: ${before} -> ${after}\n`);
await execute("2. agent -> FleetRegistry.setCap(...) (selector not in allowed_evm_calls)", {
  to: REGISTRY, data: encodeFunctionData({ abi, functionName: "setCap", args: [1000, 1, 0n, "0x"] }), gasLimit: 200_000,
});
await execute("3. agent -> send 0.5 QOR to the relayer (outflow over the 1 uqor limit)", {
  to: relayer.evm, value: (500_000n * 10n ** 12n).toString(), gasLimit: 50_000,
});
process.exit(0);
