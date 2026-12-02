# Opsonin

**An immune system for robot fleets, on QoreChain.**
*A stolen key can only stop robots. Only a post-quantum key can bring them back.*

**Live demo: https://opsonin.up.railway.app** (phone and desktop) · **Demo video (1:48): https://youtu.be/5H4SB-RCBis** · Track: **Post-Quantum AI Agents** · Testnet: `qorechain-diana` · License: Apache-2.0

![Opsonin: the fleet immune system demo](docs/featured.png)

A worm spreads through a simulated warehouse fleet. A rules-based sentinel agent watches telemetry and quarantines infected robots with real, rate-capped transactions to an on-chain `FleetRegistry`. Quarantine is **restrict-only**: a classical key is enough to *stop* a robot. **Release** needs the fleet owner's **ML-DSA-87** signature, checked on chain by the `pqcVerify` precompile. A thief holding the owner's classical key is refused.

The demo has three modes, always labelled in the status badge:
- **Live chain** (`● qorechain-diana live`): every quarantine, escalation and release is a real `qorechain-diana` transaction.
- **Replay** (`Offline replay · <date>`): a recording of the live chain, played back offline. Every tx in it is real and already confirmed; nothing is sent. The app switches to it by itself when the live sentinel is unreachable.
- **Simulation** (`Simulation · no txs`): the same engine run locally, with an unprotected fleet on the same seed for comparison. Sends nothing.

## Try it (60 seconds)
1. Open the demo. The badge should read **● qorechain-diana live**.
2. **Compromise a robot.** Watch the infection spread, then the antibody stream and membrane shells close as the sentinel's quarantine txs confirm. "Time to containment" stops when no robot is infected. Ledger links open the explorer on Testnet.
3. **Try stolen key.** The chain refuses the release (`BadPqSignature`).
4. **Release · ML-DSA-87.** The owner signs with the post-quantum key; the release confirms on chain and the robots rejoin the fleet.
5. Switch to **Simulation**, compromise a robot and press **View unprotected ⇄** to see the same outbreak without the immune system.

The live fleet is shared by every visitor, so it runs one outbreak at a time: if one is still being contained, or many robots are still quarantined, Compromise is refused with a reason. Release them, wait for the owner's auto-heal, or use Simulation.

## On-chain evidence (all real, `qorechain-diana`, EVM chain 9800)

| What | Value |
|---|---|
| FleetRegistry | [`0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78`](https://explore.qore.network/address/0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78?network=testnet) (bytecode matches `contracts/src/FleetRegistry.sol`) |
| Deploy tx | [`0xf2e7ca4c…6653faf`](https://explore.qore.network/tx/0xf2e7ca4c049fbac1e80660432df9b7f16d82310108e513e1783419d1c6653faf?network=testnet) (block 11048602) |
| Hybrid-signed tx (secp256k1 + ML-DSA-87) | [`B461BB31…61E8622A`](https://explore.qore.network/tx/B461BB3173814711B8E9D85241D0F6C8777B80E31C8CB35B5758503361E8622A?network=testnet) (`MsgOpenEVMWindow` before the deploy; the explorer shows "quantum-safe, verified on-chain, ML-DSA-87") |
| Sentinel quarantine (live loop) | [`0x5667ea45…10414ed6`](https://explore.qore.network/tx/0x5667ea45a0d4d9159403560526d6dddd83b9d60c7a3f91c5a8deb86510414ed6?network=testnet) (isolated the compromised robot R-047) |
| Owner PQ-signed release | [`0x76dbc858…e9068f62`](https://explore.qore.network/tx/0x76dbc85825cddd7628a0a1dcf6cfae6f39ebf4d2bfcd7ae7ea8b191ee9068f62?network=testnet) (released R-000, R-005, R-051: a 4,627-byte ML-DSA-87 signature over a 156-byte message, verified in-contract) |
| Stolen-key release attempt | refused with `BadPqSignature` (run as `eth_call` from the owner's address, so no fee is burned; reproducible in the demo) |
| Sentinel spending rule + agent key | [`4970565F…AC0361AF`](https://explore.qore.network/tx/4970565F00E3C4468259D25FBB0736EE7E13D36A78430047EA5EB0B8AC0361AF?network=testnet) (hybrid-signed `MsgUpdateSpendingRules` + `MsgRegisterAuthenticator`); allowed agent call [`B9D200CA…00980074`](https://explore.qore.network/tx/B9D200CA1068C14A3EBFAF140ADD818A129881D0A706C23D40AA3A9000980074?network=testnet); refused by the rule: [`E81C14D1…2A9CAF6E`](https://explore.qore.network/tx/E81C14D170894919C9D8E7DFE68456C47274F42C013D1AA637A8117C2A9CAF6E?network=testnet) (`setCap`, not an allowed call), [`CAC24F36…438FD290`](https://explore.qore.network/tx/CAC24F360850C05840F8A8475AB2800E94F543154012DE2534646969438FD290?network=testnet) (0.5 QOR, over the limit) |
| Owner (PQ-registered, possession proven) | `qor192xrlfhng0l36pdz5jjud3x25lde3g5xksvyxe` / `0x2A8C3fA6f343ff1D05A2A4a5c6c4Caa7dB98a286` |
| Sentinel (PQ-registered, possession proven) | `qor17f0njzu3j9tskqrhtyum2u8y30gntq6y2rwsyy` / `0xF25f390B9191570b00775939B570E48BD1358344` |
| Fleet | 300 robots enrolled (`deployments/qorechain-diana.json`); the live demo uses the first 60 |

**Reading the explorer.** It labels EVM-lane transactions (quarantine, release) "not quantum-safe" because it only sees the classical transaction signature. For a release, the owner's ML-DSA-87 signature travels in the calldata and the contract checks it through the `pqcVerify` precompile against the key the chain's PQC registry holds for the owner (`registered && possessionProven`). The sender's EVM window itself was opened with a hybrid PQ signature, which the explorer also notes on those pages.

Spike 0 proofs (key registration with proof of possession, unscoped → scoped windows, `pqcVerify` inside a scoped window, refusal of non-listed targets) are in [docs/CHAIN_NOTES.md](docs/CHAIN_NOTES.md#spike-0-result-25-nov-2026-pass-no-fallback-needed).

## How it maps to the track

| Requirement | Where |
|---|---|
| **Scoped EVM window** with tx / value / duration / target limits | The sentinel only sends from a window with `allowed_targets = [FleetRegistry]`, `max_txs 120`, `max_value 12 QOR` (value + max fee), `blocks 17,280` (about 5 h). Shown live in the HUD ("Sentinel leash"). Opening it needs a hybrid signature; `ensureWindow()` re-opens it before it runs low or expires, and tells a target refusal (error 27 "does not list") apart from real exhaustion |
| **Smart-account spending rules** | Proven on chain on the sentinel account (spike, 2 Dec): an agent key linked through account abstraction may only call `FleetRegistry.quarantine` (`allowed_evm_calls`), with outflow capped at 1 uqor per execution and per day. One allowed call and two refusals are on chain (table above; details in [CHAIN_NOTES](docs/CHAIN_NOTES.md#account-abstraction-smart-account-spending-rules)). The hosted sentinel service itself still sends from the scoped window, not through the agent key |
| Agent leash (contract level) | `quarantine` is restrict-only and capped at 20 robots per 60 blocks; release, sentinel rotation and cap changes are ML-DSA-87 gated. Past the cap, the owner's service escalates (still restrict-only) |
| **Authenticated messaging** | `@opsonin/envelope`: ML-DSA-87 signed command envelopes (canonical JSON, scope, expiry, single-use nonce), verified in order and fail closed, **stop always honoured**. `scripts/envelope-demo.ts` runs the verifier against a quarantine cache read from the live `FleetRegistry` (output below). The demo's robots are simulated and model these rejections as telemetry (R1–R3); they do not run the verifier |
| `pqcVerify` in a contract | `FleetRegistry.release / setSentinel / setCap` via `contracts/src/lib/QorePQC.sol` (low-level `staticcall`, exact sizes, `registered && possessionProven`, dead precompile fails closed). The signed message binds chain id, contract, owner nonce, ids and a deadline. It deliberately does not bind the epoch, so a quarantine landing between signing and relaying cannot invalidate a release (`test_qcai1_attackerCannotInvalidatePendingRelease`) |
| Foundry tests | 40 tests incl. a fuzzed restrict-only invariant, replay, cross-chain/contract, expiry, dead precompiles, missing possession proof |
| Two-stage QCAI audit | [docs/AUDIT.md](docs/AUDIT.md): both stages run (85/100 each); every finding handled, proven by a test or explained (the HIGH finding is a false positive: the nonce already moves only after a valid signature) |

### Envelope verifier against the live chain
`cd scripts && npx tsx envelope-demo.ts` (no key needed; `--offline` for no network). R-299 is outside the 60-robot live demo; the spending-rules spike's agent key quarantined it on chain, so the quarantine cases are reproducible:
```
quarantine cache: FleetRegistry 0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78.fleetState on qorechain-diana
  epoch 154, 1 of 300 robots quarantined (R-299)

ML-DSA-87 envelope signature: 4627 bytes, public key 2592 bytes

✓ R-000  operator nav.goto, fresh                       ACCEPT
✓ R-000  same envelope again (replay)                   REFUSE replay -> R2
✓ R-000  nav.goto signed by an untrusted key            REFUSE bad_signature -> R1
✓ R-000  params changed after signing                   REFUSE bad_signature -> R1
✓ R-000  arm.grip (outside the operator's scope)        REFUSE scope_violation -> R3
✓ R-000  nav.goto that expired 60 s ago                 REFUSE expired -> R2
✓ R-000  nav.goto addressed to another robot            REFUSE wrong_target -> R1
✓ R-299  nav.goto to a QUARANTINED robot                REFUSE quarantined -> POLICY
✓ R-299  stop to the same quarantined robot             ACCEPT (stop rule)
✓ R-000  nav.goto with a 2-minute-old cache             REFUSE stale_cache -> POLICY
✓ R-000  stop with a 2-minute-old cache                 ACCEPT (stop rule)

11 as expected, 0 unexpected
```

## Architecture

```
 browser (React + R3F, Web Worker sim)            Railway                              qorechain-diana
 ┌──────────────────────────────┐  WebSocket  ┌─────────────────────────────┐  scoped window  ┌──────────────────┐
 │ 3D fleet, HUD, tx log        │◄───────────►│ sentinel  (SENTINEL key)    │────quarantine──►│  FleetRegistry   │
 │ Live · Replay · Simulation   │             │ live sim → rules R1–R7 →    │                 │  restrict-only   │
 │ (immune vs unprotected,      │   HTTPS     │ authority cap → batched txs │                 │  PQ-gated widen  │
 │  same seed)                  │────────────►│ release   (OWNER key only)  │────release─────►│  pqcVerify 0x0a01│
 └──────────────────────────────┘             │ ML-DSA-87 sign, escalation  │                 │  pqcKeyStatus    │
                                              └─────────────────────────────┘                 └──────────────────┘
```

- `contracts/`: `FleetRegistry.sol` (195 lines) and `QorePQC.sol`, Foundry tests
- `packages/envelope`: PQ command envelopes · `packages/sim`: deterministic fleet + worm model · `packages/sentinel`: rules engine, authority budget, Railway services
- `apps/web`: the demo (`public/replay/live.json` is the recorded live session used by Replay) · `scripts/`: deploy, account setup, Spike 0, envelope demo, spending-rules spike, replay recorder
- `docs/`: [CHAIN_NOTES](docs/CHAIN_NOTES.md) (every chain fact we rely on, with its source), [THREAT_MODEL](docs/THREAT_MODEL.md), [AUDIT](docs/AUDIT.md), [ROADMAP](docs/ROADMAP.md), [DEMO_SCRIPT](docs/DEMO_SCRIPT.md) · how AI was used to build it: [AI_USAGE](AI_USAGE.md)

The chain is **not** in the control loop. Robots and gateways cache the quarantine set and decide locally; quarantine is applied optimistically on submit and reconciled on confirmation, and the live world re-syncs from `fleetState` every 8 s.

## Honest limits
1. Robots are **simulated**. No physical hardware in the demo.
2. The worm is **author-modelled**, inspired by public reports (Unitree credential flaws, BLE injection, DDS/ROS 2 unauthenticated topics). It is a probabilistic state model, not an exploit, and we ship no exploit code.
3. On-chain quarantine is **not real-time** (~2–4 s to confirm on testnet). Safety comes from cached state and fail-safe defaults.
4. Testnet only. Two-stage QCAI audit run (85/100 both stages); every finding answered with a test or an explanation in [docs/AUDIT.md](docs/AUDIT.md). An AI audit is not a human audit; no production-safety claim.
5. **Keys are server-side for the demo.** The sentinel's PQ key sits next to its classical key (opening a window needs a hybrid signature), so the chain-level leash only stops theft of the classical key alone. The owner key lives in a *separate* release service so a sentinel compromise does not reach it, but a production owner would sign on their own device. The UI says so on the release button tooltip and on every live release row.
6. **EVM windows expire.** A window lasts at most 17,280 blocks (about 5 h on testnet). The services re-open theirs before they run low, which needs a funded account; if funding runs out the live mode stops sending and the app falls back to the recorded Replay.
7. **Spending rules are proven, not yet in the live loop.** The rule and agent key on the sentinel account are real, but the hosted sentinel sends its quarantines from the scoped window, not through the agent key. The agent key's session lasts 24 h (testnet default) and must be re-linked to use it again.
8. Command envelopes are a tested library plus a verifier demo; the simulated robots do not run the verifier.
9. Incident reports are written by a template from the rules engine's reason codes; their hash is the on-chain `reasonHash`. No LLM decides anything, and none runs at present (LLM reports were cut for time).
10. The live fleet is shared by every visitor: one outbreak at a time, and an owner service auto-releases robots quarantined for 3+ minutes so the demo recovers.
11. "Agent leash" is a crowded category. Our difference is the restrict-only / PQ-release asymmetry applied to physical fleets.

## Run it locally
```bash
git clone https://github.com/valeriusxix/Opsonin && cd Opsonin
pnpm install
pnpm test                          # all 85 tests: vitest (envelope 22, sim 13, sentinel 10) + Foundry (40)
pnpm lint                          # biome (forge lint runs report-only in CI)
pnpm --filter @opsonin/web dev     # demo at http://localhost:5173 (?mode=sim or ?mode=replay for offline)
cd scripts && npx tsx envelope-demo.ts              # ML-DSA-87 envelopes vs the live quarantine set (read-only)
cd scripts && npx tsx record-replay.ts --verify     # re-check every tx in the recorded replay on chain
```
Chain scripts that send transactions (`scripts/deploy.ts`, `scripts/setup/`, `scripts/spike0/`, `scripts/spike-spending-rules.ts`, `scripts/record-replay.ts` without `--verify`) need funded, PQ-registered accounts in a git-ignored `.env` (see `.env.example`). Secrets never enter the browser bundle.

## License
Apache-2.0. See [LICENSE](LICENSE).
