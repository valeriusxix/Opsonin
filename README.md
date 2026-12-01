# Opsonin

**An immune system for robot fleets, on QoreChain.**
*A stolen key can only stop robots. Only a post-quantum key can bring them back.*

**Live demo: https://web-production-168263c2.up.railway.app** (phone and desktop) · Track: **Post-Quantum AI Agents** · Testnet: `qorechain-diana` · License: Apache-2.0

A worm spreads through a simulated warehouse fleet. A rules-based sentinel agent watches telemetry and quarantines infected robots with real, rate-capped transactions to an on-chain `FleetRegistry`. Quarantine is **restrict-only**: a classical key is enough to *stop* a robot. **Release** needs the fleet owner's **ML-DSA-87** signature, checked on chain by the `pqcVerify` precompile. A thief holding the owner's classical key is refused.

Everything in "Live chain" mode is a real `qorechain-diana` transaction. "Simulation" mode runs the same engine locally, side by side with an unprotected fleet on the same seed, and sends nothing.

## Try it (60 seconds)
1. Open the demo. The badge should read **● qorechain-diana live**.
2. **☣ Compromise a robot.** Watch the magenta infection pulse spread, then the antibody stream and membrane shells close as the sentinel's quarantine txs confirm. Tx links open the explorer (switch it to Testnet).
3. **🗝 Try stolen classical key.** The chain refuses the release (`BadPqSignature`).
4. **⬡ Release (ML-DSA-87).** The owner signs with the post-quantum key; the release confirms on chain and the robot rejoins the fleet.
5. Switch to **Simulation**, compromise a robot and toggle **View: Immune ⇄ Unprotected** to see the same outbreak without the immune system.

## On-chain evidence (all real, `qorechain-diana`, EVM chain 9800)

| What | Value |
|---|---|
| FleetRegistry | `0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78` |
| Deploy tx | `0xf2e7ca4c049fbac1e80660432df9b7f16d82310108e513e1783419d1c6653faf` (block 11048602) |
| Hybrid-signed tx (secp256k1 + ML-DSA-87) | `B461BB3173814711B8E9D85241D0F6C8777B80E31C8CB35B5758503361E8622A` (`MsgOpenEVMWindow` before the deploy) |
| Sentinel quarantine (live loop) | `0x5667ea45a0d4d9159403560526d6dddd83b9d60c7a3f91c5a8deb86510414ed6` (isolated the compromised robot R-047) |
| Owner PQ-signed release | `0x76dbc85825cddd7628a0a1dcf6cfae6f39ebf4d2bfcd7ae7ea8b191ee9068f62` (4,627-byte ML-DSA-87 signature over a 156-byte message, verified in-contract) |
| Stolen-key release attempt | refused with `BadPqSignature` (run as `eth_call` from the owner's address, so no fee is burned; reproducible in the demo) |
| Owner (PQ-registered, possession proven) | `qor192xrlfhng0l36pdz5jjud3x25lde3g5xksvyxe` / `0x2A8C3fA6f343ff1D05A2A4a5c6c4Caa7dB98a286` |
| Sentinel (PQ-registered) | `qor17f0njzu3j9tskqrhtyum2u8y30gntq6y2rwsyy` / `0xF25f390B9191570b00775939B570E48BD1358344` |
| Fleet | 300 robots enrolled (`deployments/qorechain-diana.json`); the live demo uses the first 60 |

Spike 0 proofs (key registration with proof of possession, unscoped → scoped windows, `pqcVerify` inside a scoped window, refusal of non-listed targets) are in [docs/CHAIN_NOTES.md](docs/CHAIN_NOTES.md#spike-0-result-25-nov-2026-pass-no-fallback-needed).

## How it maps to the track

| Requirement | Where |
|---|---|
| **Scoped EVM window** with tx / value / duration / target limits | The sentinel only sends from a window with `allowed_targets = [FleetRegistry]`, `max_txs 120`, `max_value 12 QOR` (value + max fee), `blocks 17,280`. Shown live in the HUD ("Scoped EVM window"). Opening it needs a hybrid signature; `ensureWindow()` refreshes it and tells a target refusal (error 27 "does not list") apart from real exhaustion |
| Agent leash | Contract-level: `quarantine` is restrict-only and capped at 20 robots per 60 blocks; release, sentinel rotation and cap changes are ML-DSA-87 gated. Past the cap, the owner's service escalates (still restrict-only) |
| Authenticated messaging | `@opsonin/envelope`: ML-DSA-87 signed command envelopes (canonical JSON, scope, expiry, nonce), ordered fail-closed verification, **stop always honoured** |
| `pqcVerify` in a contract | `FleetRegistry.release / setSentinel / setCap` via `contracts/src/lib/QorePQC.sol` (low-level `staticcall`, exact sizes, `registered && possessionProven`, dead precompile fails closed) |
| Foundry tests | 40 tests incl. a fuzzed restrict-only invariant, replay, cross-chain/contract, expiry, dead precompiles, missing possession proof |
| Smart-account spending rules | **Not implemented.** See limits below |
| Two-stage QCAI audit | [docs/AUDIT.md](docs/AUDIT.md): both stages run (85/100 each); every finding handled, proven by a test or explained |

## Architecture

```
 browser (React + R3F, Web Worker sim)            Railway                              qorechain-diana
 ┌──────────────────────────────┐  WebSocket  ┌─────────────────────────────┐  scoped window  ┌──────────────────┐
 │ 3D fleet, HUD, tx log        │◄───────────►│ sentinel  (SENTINEL key)    │────quarantine──►│  FleetRegistry   │
 │ Simulation: immune vs        │             │ live sim → rules R1–R7 →    │                 │  restrict-only   │
 │ unprotected, same seed       │   HTTPS     │ authority cap → batched txs │                 │  PQ-gated widen  │
 │                              │────────────►│ release   (OWNER key only)  │────release─────►│  pqcVerify 0x0a01│
 └──────────────────────────────┘             │ ML-DSA-87 sign, escalation  │                 │  pqcKeyStatus    │
                                              └─────────────────────────────┘                 └──────────────────┘
```

- `contracts/`: `FleetRegistry.sol` (~210 lines) and `QorePQC.sol`, Foundry tests
- `packages/envelope`: PQ command envelopes · `packages/sim`: deterministic fleet + worm model · `packages/sentinel`: rules engine, authority budget, Railway services
- `apps/web`: the demo · `scripts/`: Spike 0, deploy, account setup · `docs/CHAIN_NOTES.md`: every chain fact we rely on, with its source

The chain is **not** in the control loop. Robots and gateways cache the quarantine set and decide locally; quarantine is applied optimistically on submit and reconciled on confirmation, and the live world re-syncs from `fleetState` every 8 s.

## Honest limits
1. Robots are **simulated**. No physical hardware in the demo.
2. The worm is **author-modelled**, inspired by public reports (Unitree credential flaws, BLE injection, DDS/ROS 2 unauthenticated topics). It is a probabilistic state model, not an exploit, and we ship no exploit code.
3. On-chain quarantine is **not real-time** (~2–4 s to confirm on testnet). Safety comes from cached state and fail-safe defaults.
4. Testnet only. Two-stage QCAI audit run (85/100 both stages); every finding answered with a test or an explanation in [docs/AUDIT.md](docs/AUDIT.md). An AI audit is not a human audit; no production-safety claim.
5. **Keys are server-side for the demo.** The sentinel's PQ key sits next to its classical key (opening a window needs a hybrid signature), so the chain-level leash only stops theft of the classical key alone. The owner key lives in a *separate* release service so a sentinel compromise does not reach it, but a production owner would sign on their own device.
6. **Smart-account spending rules are not implemented.** The sentinel is a scoped-window EOA plus a contract-level cap. Account-abstraction spending rules (`MsgUpdateSpendingRules`, testnet only) are on the roadmap.
7. Incident reports are written by a template from the rules engine's reason codes. No LLM decides anything (and none runs at present).
8. The live fleet is shared by every visitor; compromise is rate-limited and an owner service auto-releases quarantined robots every few minutes so the demo recovers.
9. "Agent leash" is a crowded category. Our difference is the restrict-only / PQ-release asymmetry applied to physical fleets.

## Run it locally
```bash
pnpm install
pnpm -r test                       # vitest: envelope 22, sim 12, sentinel 10
(cd contracts && forge test)       # 40 Foundry tests
pnpm --filter @opsonin/web dev     # demo at http://localhost:5173 (?mode=sim for offline)
```
Chain scripts need a funded, PQ-registered account in a git-ignored `.env` (see `.env.example`, `scripts/setup/`, `scripts/spike0/`, `scripts/deploy.ts`). Secrets never enter the browser bundle.

## License
Apache-2.0. See [LICENSE](LICENSE).
