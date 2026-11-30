/**
 * Chain access for the services: native-lane hybrid txs, scoped EVM windows, serialized EVM sends.
 * Security checks fail closed; any unexpected chain answer stops sending rather than guessing.
 */
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner, deriveUnifiedAccount, openEvmWindowMsg, fetchEvmWindow, classifyEvmWindowRejection,
  type UnifiedAccount, type EncodeObject, type EvmWindow,
} from "@qorechain/sdk";
import { evmWindowCost } from "@qorechain/evm/window";
import {
  createPublicClient, createWalletClient, defineChain, http, keccak256, stringToBytes, parseAbi,
  BaseError, ContractFunctionRevertedError, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Config } from "./config.ts";

export const registryAbi = parseAbi([
  "function quarantine(bytes32[] ids, bytes32 reasonHash)",
  "function ownerQuarantine(bytes32[] ids, bytes32 reasonHash)",
  "function release(bytes32[] ids, uint64 deadline, bytes pqSig)",
  "function releaseMessage(bytes32[] ids, uint64 deadline) view returns (bytes)",
  "function fleetState(bytes32[] ids) view returns (uint64 currentEpoch, bool[] enrolled, bool[] quarantined)",
  "function quarantineBudget() view returns (uint32 remaining, uint64 windowEndsAtBlock)",
  "function epoch() view returns (uint64)",
  "function ownerNonce() view returns (uint256)",
  "function sentinel() view returns (address)",
  "function owner() view returns (address)",
  "error CapExceeded(uint32 used, uint32 max)",
  "error BadPqSignature()",
  "error NotSentinel()",
  "error NotOwner()",
  "error Expired()",
  "error Empty()",
  "error NotEnrolled(bytes32 id)",
]);

export const robotIdOf = (fleetId: string, i: number) => keccak256(stringToBytes(`opsonin:${fleetId}:r-${String(i).padStart(3, "0")}`));

const UA = { "user-agent": "opsonin-sentinel/0.1" };

export class Chain {
  readonly pub;
  readonly wallet;
  private transport?: StargateClient;
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(readonly cfg: Config, readonly acct: UnifiedAccount) {
    const evmChain = defineChain({
      id: cfg.evmChainId, name: "QoreChain Testnet", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
      rpcUrls: { default: { http: [cfg.evmRpc] } }, testnet: true,
    });
    this.pub = createPublicClient({ chain: evmChain, transport: http(cfg.evmRpc, { fetchOptions: { headers: UA } }) });
    this.wallet = createWalletClient({ chain: evmChain, account: privateKeyToAccount(acct.privateKey as Hex), transport: http(cfg.evmRpc, { fetchOptions: { headers: UA } }) });
  }

  static async create(cfg: Config) {
    return new Chain(cfg, await deriveUnifiedAccount(cfg.mnemonic.trim()));
  }

  get address() { return this.acct.evm as Hex; }
  get cosmos() { return this.acct.cosmos; }

  /** Run tasks strictly one after another (one nonce stream per account). */
  serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async getJson(path: string) {
    const r = await fetch(this.cfg.rest + path, { headers: UA });
    if (!r.ok) throw new Error(`GET ${path} -> ${r.status}`);
    return r.json() as Promise<any>;
  }

  async balanceUqor(): Promise<bigint> {
    const j = await this.getJson(`/cosmos/bank/v1beta1/balances/${this.cosmos}/by_denom?denom=uqor`);
    return BigInt(j.balance?.amount ?? "0");
  }

  window(): Promise<EvmWindow> {
    return fetchEvmWindow({ rest: this.cfg.rest, address: this.cosmos });
  }

  private async sendNative(messages: EncodeObject[], gas: number) {
    const j = await this.getJson(`/cosmos/auth/v1beta1/accounts/${this.cosmos}`);
    const a = j.account?.base_account ?? j.account;
    this.transport ??= await StargateClient.connect(this.cfg.rpc);
    const signer = new EthNativeSigner(this.acct, { signMode: "hybrid", rest: this.cfg.rest });
    return signer.signAndBroadcast(this.transport, {
      chainId: this.cfg.chainId, accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence), messages,
      fee: { amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.15)) }], gas: String(gas) },
    });
  }

  async feeParams() {
    const gp = await this.pub.getGasPrice();
    return { maxFeePerGas: gp * 2n, maxPriorityFeePerGas: gp / 10n };
  }

  /**
   * Keep a scoped window open: allowed_targets = [FleetRegistry] only. Re-opens when expired or low.
   * Returns the hybrid tx hash when it opened one. Never call while an EVM tx is in flight (nonce).
   */
  async ensureWindow(p: { minTxs: number; minValueUqor: bigint; minBlocks: number; open: { blocks: number; maxTxs: number; maxValueUqor: bigint } }) {
    const w = await this.window();
    const targetOk = w.allowedTargets.length === 1 && w.allowedTargets[0]!.toLowerCase() === this.cfg.registry.toLowerCase();
    if (w.found && w.live && targetOk && w.remainingTxs >= BigInt(p.minTxs) && w.remainingValue >= p.minValueUqor && w.remainingBlocks >= BigInt(p.minBlocks)) return { opened: null as string | null, window: w };
    const bal = await this.balanceUqor();
    if (bal < p.open.maxValueUqor * 2n) throw new Error(`balance ${bal} uqor too low to safely open a ${p.open.maxValueUqor} uqor window`);
    const res = await this.sendNative([openEvmWindowMsg({
      sender: this.cosmos, blocks: p.open.blocks, maxTxs: p.open.maxTxs, maxValue: p.open.maxValueUqor.toString(), allowedTargets: [this.cfg.registry],
    })], 500_000);
    if (res.code !== 0) throw new Error(`open window failed code=${res.code}`);
    await new Promise((r) => setTimeout(r, 2500)); // let the nonce advance land before signing EVM txs
    return { opened: res.transactionHash, window: await this.window() };
  }

  /** Send one call to the registry. Simulates first so a revert never burns a window slot. */
  async call(functionName: "quarantine" | "ownerQuarantine" | "release", args: readonly unknown[]) {
    const fp = await this.feeParams();
    try {
      await this.pub.simulateContract({ address: this.cfg.registry, abi: registryAbi, functionName, args: args as any, account: this.address });
    } catch (e) {
      return { ok: false as const, reason: revertName(e) };
    }
    const gas = ((await this.pub.estimateContractGas({ address: this.cfg.registry, abi: registryAbi, functionName, args: args as any, account: this.address })) * 13n) / 10n;
    const nonce = await this.pub.getTransactionCount({ address: this.address, blockTag: "pending" });
    let hash: Hex;
    try {
      hash = await this.wallet.writeContract({ address: this.cfg.registry, abi: registryAbi, functionName, args: args as any, gas, nonce, ...fp, chain: this.wallet.chain, account: this.wallet.account! });
    } catch (e) {
      return { ok: false as const, reason: windowReason(e) };
    }
    return { ok: true as const, hash, cost: evmWindowCost({ gas, maxFeePerGas: fp.maxFeePerGas }), receipt: this.pub.waitForTransactionReceipt({ hash, timeout: 60_000 }) };
  }

  read<T>(functionName: string, args: readonly unknown[] = []): Promise<T> {
    return this.pub.readContract({ address: this.cfg.registry, abi: registryAbi, functionName: functionName as any, args: args as any }) as Promise<T>;
  }
}

export function revertName(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? "reverted";
  }
  return windowReason(e);
}

/**
 * Map an EVM-lane refusal. NOTE (Spike 0): a recipient outside allowed_targets is refused with
 * code 27 "exhausted" + "does not list ... as an allowed recipient". That is NOT exhaustion:
 * re-opening the same window would loop, so report it as "target-not-allowed".
 */
export function windowReason(e: unknown): string {
  const msg = collectMessages(e);
  if (/does not list .* as an allowed recipient/i.test(msg)) return "window:target-not-allowed";
  const k = classifyEvmWindowRejection(e) ?? classifyEvmWindowRejection(msg);
  return k ? `window:${k}` : `error:${msg.slice(0, 160)}`;
}

function collectMessages(e: unknown): string {
  const parts: string[] = [];
  let cur: any = e;
  for (let i = 0; cur && i < 6; i++) {
    if (cur.details) parts.push(String(cur.details));
    if (cur.message) parts.push(String(cur.message));
    cur = cur.cause;
  }
  return parts.join(" | ");
}
