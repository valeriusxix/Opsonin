/**
 * Deploy FleetRegistry on qorechain-diana from OWNER and enrol the demo fleet.
 *   (cd ../contracts && forge build) && npx tsx deploy.ts [robots=300] [cap=20] [windowBlocks=60]
 *
 * Order (chain rule): open an UNSCOPED window (scoped windows refuse contract creation)
 * -> read nonce -> deploy -> enrol in batches. Writes public info only to deployments/qorechain-diana.json.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { encodeDeployData, encodeFunctionData, keccak256, stringToBytes, type Hex, type Abi } from "viem";
import { loadAccount } from "./lib/accounts.ts";
import { pub, wallet, openWindow, feeParams, windowCostUqor, freshNonce } from "./lib/evm.ts";
import { chain } from "./lib/chain.ts";

export const FLEET_ID = "fleet-1";
export const robotId = (i: number) => keccak256(stringToBytes(`opsonin:${FLEET_ID}:r-${String(i).padStart(3, "0")}`));

const [nRobots = 300, cap = 20, windowBlocks = 60] = process.argv.slice(2).map(Number);
const art = JSON.parse(readFileSync(resolve(import.meta.dirname, "../contracts/out/FleetRegistry.sol/FleetRegistry.json"), "utf8"));
const abi = art.abi as Abi;
const owner = await loadAccount("OWNER");
const sentinel = await loadAccount("SENTINEL");
const w = wallet(owner);
const fp = await feeParams();

const deployData = encodeDeployData({ abi, bytecode: art.bytecode.object as Hex, args: [owner.evm, sentinel.evm, cap, windowBlocks] });
const deployGas = ((await pub.estimateGas({ account: owner.evm as Hex, data: deployData })) * 13n) / 10n;
const batches: number[][] = [];
for (let i = 0; i < nRobots; i += 100) batches.push(Array.from({ length: Math.min(100, nRobots - i) }, (_, k) => i + k));
const enrollGasEach = 3_500_000n;
const budget = windowCostUqor(deployGas + enrollGasEach * BigInt(batches.length), fp.maxFeePerGas) + 200_000n;

const win = await openWindow(owner, { blocks: 900, maxTxs: 1 + batches.length, maxValueUqor: budget });
console.log(`unscoped window (hybrid) ${win.transactionHash} budget ${budget} uqor`);
await new Promise((r) => setTimeout(r, 2500));

const deployTx = await w.sendTransaction({ data: deployData, gas: deployGas, nonce: await freshNonce(owner), ...fp });
const rc = await pub.waitForTransactionReceipt({ hash: deployTx });
if (rc.status !== "success" || !rc.contractAddress) throw new Error(`deploy failed ${deployTx}`);
const registry = rc.contractAddress;
console.log(`FleetRegistry ${registry} tx ${deployTx} block ${rc.blockNumber} gas ${rc.gasUsed}`);

const enrollTxs: Hex[] = [];
for (const b of batches) {
  const data = encodeFunctionData({ abi, functionName: "enroll", args: [b.map(robotId)] });
  const gas = ((await pub.estimateGas({ account: owner.evm as Hex, to: registry, data })) * 13n) / 10n;
  const h = await w.sendTransaction({ to: registry, data, gas, nonce: await freshNonce(owner), ...fp });
  const r = await pub.waitForTransactionReceipt({ hash: h });
  if (r.status !== "success") throw new Error(`enroll failed ${h}`);
  enrollTxs.push(h);
  console.log(`enrolled ${b[0]}..${b[b.length - 1]} tx ${h} gas ${r.gasUsed}`);
}

const out = {
  network: chain.chainId,
  evmChainId: chain.evmChainId,
  fleetId: FLEET_ID,
  robotIdScheme: "keccak256(utf8('opsonin:' + fleetId + ':r-' + zeroPad3(i)))",
  robots: nRobots,
  FleetRegistry: registry,
  owner: { cosmos: owner.cosmos, evm: owner.evm },
  sentinel: { cosmos: sentinel.cosmos, evm: sentinel.evm },
  cap: { maxQuarantinePerWindow: cap, windowBlocks },
  txs: { openUnscopedWindow: win.transactionHash, deploy: deployTx, enroll: enrollTxs },
  deployedBlock: rc.blockNumber.toString(),
  deployedAt: new Date().toISOString(),
};
mkdirSync(resolve(import.meta.dirname, "../deployments"), { recursive: true });
writeFileSync(resolve(import.meta.dirname, "../deployments/qorechain-diana.json"), JSON.stringify(out, null, 2) + "\n");
console.log("wrote deployments/qorechain-diana.json");
process.exit(0);
