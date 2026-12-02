# ACCEPTANCE_AUDIT.md — Opsonin: definition of done, and the audit you must run

Spec of record: `AGENT.md`. This file says what the **finished** product must be, and how you report against it.
Time: deadline is **Wed 2 Dec 2026 23:59 UTC**; target submission **12:00 UTC**. Feature freeze has passed. Judge by what is in the repo **now**.

## 0. Audit rules (read first)
1. **Evidence or it did not happen.** An item is `DONE` only if you ran or opened it in this session and can cite proof: file path + function name, a passing test name, a command output, or a tx hash that you checked on-chain (RPC `eth_getTransactionReceipt` / REST, not from memory or README).
2. Statuses: `DONE` · `PARTIAL` (works but incomplete) · `STUBBED` (fake, mocked, hardcoded, or placeholder behind a real-looking UI) · `NOT BUILT` · `CANNOT VERIFY` (needs a human, e.g. video, phone test).
3. For every item that is not `DONE`, give the **reason** (what blocked it: time, chain behaviour, SDK gap, bug, decision to cut), the **evidence**, the **impact on judging**, and a **fix estimate** in hours.
4. **Do not fix anything during the audit.** Do not edit code to make an item pass. Only write `AUDIT_REPORT.md`. (Exception: you may create a throwaway test script outside `src` to check a claim.)
5. **Never fabricate or soften.** A tx hash you cannot find on-chain is `FAKED`. A README claim that the code does not back is a defect, so list it under §6.
6. Compare README and UI wording to reality: anything shown as "live", "on-chain", "AI", "post-quantum" must be true as shipped.

## 1. What the finished product is
**Opsonin** is an immune system for robot fleets, on QoreChain testnet `qorechain-diana` (EVM chain ID 9800).
- Commands to robots travel in **PQ-signed envelopes** (ML-DSA-87): scope, expiry, one-time nonce.
- A **sentinel** (deterministic rules; an LLM only writes incident reports) detects compromise and **quarantines** robots through a **restrict-only** call to `FleetRegistry`.
- **Release** from quarantine requires the fleet owner's **ML-DSA-87 signature, verified on-chain** with the `pqcVerify` precompile.
- The sentinel account runs inside a **scoped EVM window** (limited targets, tx count, value, duration) and a **spending cap** (smart account), so even the agent is on a leash.
- A **browser 3D simulation** (mobile + desktop) shows a worm spreading through a simulated fleet, with an **Unprotected vs Immune** A/B on the same seed. Quarantines in the Immune world are **real testnet transactions**, with a clearly labelled offline replay when the chain or window is unavailable.
- Pitch line that the product must actually prove: *a stolen key can only stop robots; only a post-quantum key can bring them back.*

## 2. NON-NEGOTIABLES (any one missing = serious defect; report first)
| ID | Requirement | Proof to collect |
|---|---|---|
| N1 | `FleetRegistry` deployed on `qorechain-diana`; address in README; verified live | `eth_getCode` non-empty; explorer link opens |
| N2 | `quarantine()` callable only by the sentinel, **restrict-only** (cannot un-quarantine), batched, **rate-capped** | Contract code + tests for each property |
| N3 | `release()` authorised **only** by a valid ML-DSA-87 signature via `pqcVerify`, owner key checked with `pqcKeyStatus` (`registered && possessionProven`), replay-protected (chainId, contract address, ids, nonce, epoch) | Code + tests: wrong sig, wrong nonce, replay, wrong chain/contract all revert |
| N4 | Precompile calls **fail closed** (empty `0x` return from an inactive precompile must not authorise anything) | A test that mocks an empty return |
| N5 | **At least one hybrid-signed (secp256k1 + ML-DSA-87) tx** on testnet, hash in README, confirmed on-chain | Hash + receipt/REST output |
| N6 | A **real on-chain quarantine tx** and a **real on-chain PQ-signed release tx**, hashes in README, found on-chain, and the release signature was **really verified by the contract** (not bypassed, not owner-EOA shortcut) | Hashes + decoded events `Quarantined`, `Released` |
| N7 | A negative case: **a release attempt with a classical key / bad signature fails on-chain or in tests, and this is demonstrable** | Failed tx hash or test + UI path |
| N8 | **Scoped EVM window** for the sentinel (`allowed_targets` includes only `FleetRegistry`, finite `max_txs`, `max_value`, `blocks`); window state visible (query output in README and/or UI) | `GET /qorechain/pqc/v1/evm_window/{addr}` output |
| N9 | **Envelope library**: canonical encoding, ML-DSA-87 sign/verify, verify order fail-closed: signature → issuer trusted → scope → time window → nonce unseen → not quarantined (cached epoch) → cache fresh; `stop` always allowed | Source + vitest names; stale-cache test |
| N10 | **Sentinel rules engine** (R1-R6 at minimum; R7 optional) producing quarantine decisions; batching; authority-budget cap mirrored client-side | Source + tests |
| N11 | **Simulation**: deterministic seed, Web Worker, worm spread, A/B (Unprotected vs Immune), stats (infected over time, time-to-containment, operational %) | Same seed → identical curve test |
| N12 | **3D UI works on a phone and a laptop**, no crash, usable touch controls, bottom-sheet HUD on mobile, low-power fallback, static fallback if WebGL missing | Playwright mobile/desktop runs; screenshots at 390×844 and 1440×900 |
| N13 | **Public demo URL live**, loads < ~3 s shell, no secrets in the bundle | Fetch it; grep the built bundle for keys |
| N14 | **Offline replay mode** is clearly labelled and uses **recorded real txs**; no fake tx hash anywhere | Code path + fixtures + UI badge |
| N15 | No private keys, API keys, or `.env` in git history or in the client bundle; `.env.example` exists | Secret scan over the full history |
| N16 | Repo: **MIT or Apache-2.0** `LICENSE`, README, featured image (16:9, ≥ 1200×675), tests runnable with one command, deploy script | File checks, run `test` |
| N17 | README includes the **honest limits**: simulated robots, author-modelled worm, testnet only, not real-time on-chain, quarantine latency, window expiry, demo-key release | README section present and accurate |
| N18 | Foundry/Hardhat tests for the contract; QCAI audit run (both stages if the tool offers them) with results linked or summarised | Test output; audit report/screenshot path |

## 3. What a judge must be able to see and test (walk each flow; record pass/fail)
1. **Open the URL** on a phone and a laptop. Scene renders, HUD readable, no console errors. Chain status badge shows `online` or `offline replay` honestly.
2. **Compromise one robot** in the *Unprotected* world. The infection visibly spreads and the stats climb.
3. Same seed in the *Immune* world: infection is **contained**; quarantined robots are visibly enclosed; the incident feed shows a plain-English report per quarantine.
4. **Tx log** lists each quarantine with a **clickable explorer link** and a `pending → confirmed` badge; links resolve to real txs on testnet.
5. **Release flow**: owner signs with the ML-DSA key → the contract verifies → robot resumes. The tx is real.
6. **Attack attempt**: try to release (or widen the sentinel's powers) with a classical key or bad signature → it **fails**, visibly, with a reason.
7. **Sentinel leash** is visible: window state (txs/value/blocks left), authority budget, spending cap.
8. **Repo path**: a judge can clone, `install`, run tests, read the contract, and run the deploy/replay script from the README alone.
9. **Video** (≤ 3 min) shows flows 2-6 with the real tx hashes. *(Mark `CANNOT VERIFY` unless the file is in the repo; list who owns it.)*

## 4. Core code that must exist (check each path; names may differ, report the real ones)
- `contracts/FleetRegistry.sol` with `enroll`, `quarantine`, `release`, `setSentinel` (PQ-gated), views `isQuarantined`, `fleetState`, `epoch`; events `Enrolled`, `Quarantined`, `Released`, `SentinelRotated`; no upgradeability.
- Contract tests for the invariants: quarantine never un-quarantines; release rejects bad sig/nonce/replay/wrong chain/contract; sentinel rate cap; **dead precompile fails closed**; epoch strictly increases.
- `packages/envelope`: build / canonicalise / sign / verify / nonce store, with the ordered checks in N9.
- `packages/sentinel`: rules R1-R6, scoring with hysteresis, batching, tx sender, `ensureWindow()` (query, re-open on low/expired, handles errors 26/27/28), LLM report writer with template fallback and **no chain access**.
- `packages/sim`: seeded PRNG, worm model, A/B worlds, runs in a Web Worker.
- `apps/web`: R3F scene with instanced robots, membrane/pulse shaders, HUD, mobile bottom sheet, low-power mode, context-loss handling, tx log, A/B toggle, offline replay.
- `scripts/`: deploy (unscoped window → deploy → scoped window), register-key, seed-fleet, replay.
- `docs/`: `CHAIN_NOTES.md` with confirmed facts, `THREAT_MODEL.md`, `ROADMAP.md`, `DEMO_SCRIPT.md`.
- CI: lint, types, tests, secret scan.

## 5. Checks to run (and record the output of)
1. Install and run all tests (contract + TS). Report pass/fail counts and any skipped tests.
2. `eth_getCode` for the contract, `eth_getTransactionReceipt` for **every tx hash** in README/UI/fixtures; decode logs; confirm sender, target, and event.
3. Query the window for the sentinel address and for the owner; confirm `allowed_targets`, remaining counters, expiry.
4. Call `pqcKeyStatus` for the owner and the sentinel; confirm `registered && possessionProven`.
5. Re-run the sim twice with one seed; compare curves.
6. Build the web app; grep `dist/` for `sk-`, `ANTHROPIC`, 64-hex strings, and private-key patterns. Scan git history (`gitleaks` or equivalent).
7. Run Playwright (or a headless browser) at 390×844, 768×1024, 1440×900: load, Compromise, quarantine appears, no uncaught errors; report fps if measurable.
8. Search the code for `TODO`, `FIXME`, `mock`, `fake`, `hardcoded`, `Math.random` in the sim, hardcoded tx hashes, and any UI text claiming "live" for non-live data.
9. Check README claims line by line against the code.

## 6. Output: write `AUDIT_REPORT.md`, then reply with the summary
Structure:
1. **Verdict** (3 lines): can we submit as is, yes or no, and the single biggest risk.
2. **Scorecard table:** ID · requirement · status · evidence · reason if not DONE · judging impact (High/Med/Low) · fix hours.
3. **Judge-flow results** (§3, flows 1-9, pass/fail with notes).
4. **Defects and misleading claims** (README/UI/video vs reality, anything `STUBBED` or `FAKED`).
5. **What was not built and why** (honest, specific: time, chain constraint, SDK gap, decision, bug).
6. **Fix plan for the remaining time**, ordered by judging impact ÷ effort, with hours, assuming ~{HOURS_LEFT} hours remain until 23:59 UTC. Mark what a human must do (video, funding, phone test, submission form).
7. **Do-not-ship list**: anything that must be removed or relabelled to stay honest.

After writing the report, stop and wait for my instructions. Do not start fixing.