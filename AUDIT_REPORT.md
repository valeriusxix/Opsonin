# AUDIT_REPORT.md: Opsonin acceptance audit

> **Snapshot, kept for the record.** This audit describes the repo at `79056e6`, before the fixes made the same day (commits `d70249d`…`fff7c64`): testnet explorer links, mobile chain badge, offline replay of recorded txs, spending-rules spike, envelope demo, featured image, one-command tests, lint, ROADMAP and DEMO_SCRIPT. See the README for the current state. `AGENT.md`, the build brief it cites as spec of record, was removed after the build and remains in git history.

Audited **2 Dec 2026, 04:25–05:15 UTC**, against `ACCEPTANCE_AUDIT.md` (spec of record: `AGENT.md`). Repo: local `main` = `origin/main` = `79056e6`. The working tree also has an uncommitted `apps/web/e2e/shots.mjs` edit and the untracked `AI_USAGE.md`, `ACCEPTANCE_AUDIT.md` and `Assets/`. Judges see GitHub HEAD only.
**No code was changed.** Throwaway check scripts live outside the repo, in the session scratchpad.
**Time left: 18.6 h** to 23:59 UTC on 2 Dec (clock read at 05:25:57 UTC). **6.6 h** remain to the 12:00 UTC target.

---

## 1. Verdict

1. **Can we submit as is? No.** Two hard submission items are absent from the repo and README: the **≤3-min video** and the **featured image** (16:9, ≥1200×675). Drafts of both exist **outside the repo** in a local temp folder (`%TEMP%\media`): `opsonin-demo.mp4` (2:22, 1280×720, **silent**) and `featured-live.png` (1280×720). Both were recorded 1 Dec ~03:12 UTC on the **old UI**, before redesign `324ad7f`. In addition, **`AI_USAGE.md` is not committed**, so the public repo doesn't have it and Best AI-Native is not reachable.
2. **The engineering is real and holds up.** Every tx hash in the README, deployments, docs and UI was found on chain (**40 of 40** enumerated, plus 3 more seen in logs and `/health`). The deployed bytecode is **byte-identical** to `FleetRegistry.sol`. All **84 tests** pass. The live PQ release and the stolen-key refusal both work from the UI.
3. **Single biggest risk:** the hard artefacts (video and image not shipped, drafts outdated), followed by two weak AI-Agents rubric lines. **Smart-account spending rules are not built.** **Authenticated messaging** exists only as a library that the demo never uses.

---

## 2. Scorecard

Statuses: DONE · PARTIAL · STUBBED · NOT BUILT · CANNOT VERIFY · FAKED. Impact = judging impact.

### 2a. Non-negotiables (§2)

| ID | Requirement | Status | Evidence (gathered this session) | Reason if not DONE | Impact | Fix h |
|---|---|---|---|---|---|---|
| N1 | FleetRegistry deployed, address in README, verified live | **DONE** | `eth_getCode(0x5a69…1f78)` = 7,017 bytes. Matches `contracts/out/FleetRegistry.sol` deployedBytecode exactly, with the immutable `owner` masked (immutable = `0x2A8C…a286`). Deploy tx `0xf2e7…3faf` success, block 11048602, creator = owner. Explorer `/address/…?network=testnet` opens the account page (account no. 23453). | — | — | 0 |
| N2 | `quarantine` sentinel-only, restrict-only, batched, rate-capped | **DONE** | `FleetRegistry.quarantine` / `_quarantine`. Tests `test_onlySentinelQuarantines`, `testFuzz_quarantineNeverUnquarantines` (256 runs), `test_sentinelCannotExceedCap`, `test_capWindowRolls`, `test_capBatchIsAtomic`. On chain: `eth_call quarantine` from the owner reverts `NotSentinel`. `maxQuarantinePerWindow=20`, `windowBlocks=60`. Live batches of 1–4 ids seen. | — | — | 0 |
| N3 | `release` only by ML-DSA-87 via `pqcVerify`; key via `pqcKeyStatus` (`registered && possessionProven`); replay-bound (chainId, contract, ids, nonce, **epoch**) | **PARTIAL** | `release` → `_consumeOwnerSig` → `QorePQC.verifyFor` → `trustedPubkey` (registered, possessionProven, alg 1, 2592 B) → `verify` (exact sizes, `ret.length==32 && ==1`). Message = `RELEASE_DOMAIN‖chainid‖this‖ownerNonce‖deadline‖keccak(ids)`. Tests: `test_releaseFailsWithWrongSignature`, `test_releaseReplayFails`, `test_releaseBoundToChainAndContract`, `test_releaseBoundToIds`, `test_releaseExpired`, `test_keyWithoutPossessionProofRejected`. | **Epoch is not in the signed message; `deadline` replaces it.** This was a documented design decision (AGENT.md §5.1, 25 Nov): binding epoch would let any intervening quarantine invalidate a pending release (`test_qcai1_attackerCannotInvalidatePendingRelease`, `test_releaseSurvivesInterveningQuarantines`). The deviation is sound but differs from the letter of N3. | Low | 0 (keep; state it in README) |
| N4 | Precompile calls fail closed on empty `0x` | **DONE** | `QorePQC.sol` uses low-level `staticcall` with length checks. Tests: `test_deadVerifyPrecompileFailsClosed`, `test_deadKeyStatusFailsClosed`, `test_deadPrecompile_verifyFalse`, `test_deadPrecompile_noTrustedKey`, `test_verify_wrongReturnLength`, `test_verify_precompileReverts`. | — | — | 0 |
| N5 | ≥1 hybrid-signed tx on testnet, hash in README, confirmed | **DONE** | REST `/cosmos/tx/v1beta1/txs/B461BB31…622A`: code 0, height 11048596, msg `MsgOpenEVMWindow`, extension `/qorechain.pqc.v1.PQCHybridSignature`, `pqc_signature` 4,627 B, `algorithm_id 1`. Explorer (`?network=testnet`) shows **"quantum-safe · verified on-chain · ML-DSA-87"**. 3 more hybrid txs from CHAIN_NOTES also verified (9700A1…, 4DD4B3…, 0C4B69…). | — | — | 0 |
| N6 | Real on-chain quarantine tx + real PQ-signed release tx, really verified by the contract | **DONE** | Quarantine `0x5667…4ed6`: success, from SENTINEL, `quarantine([R-047])`, event `Quarantined(id=R-047, epoch 6, by=sentinel)`. Release `0x76db…8f62`: success, `release(3 ids, deadline, pqSig=4,627 B)`, 3× `Released` (ownerNonce 0). The relayer was the owner EOA, but `release` has **no `msg.sender` shortcut**: it always runs `verifyFor`, and the bytecode matches the source. This session's UI produced 2 more releases (`0x41e8…`, `0x05fb…`), and the release service's `/health` listed 3 auto-heal releases (`0xc7b6…`, `0x7767…`, `0x7864…`). All 5 carry a 4,627 B signature. | — (cosmetic: the README release frees robots 0, 5, 51, not the README's quarantined R-047) | — | 0 |
| N7 | Negative case: classical key / bad signature release fails, demonstrably | **DONE** | Tests `test_stolenClassicalOwnerKeyCannotRelease`, `test_releaseFailsWithWrongSignature`. This session, `eth_call release` **from the owner's address** with (a) a fresh non-owner ML-DSA-87 signature over the real 156-byte message, (b) an empty signature, (c) random 4,627 B: all three revert `BadPqSignature`. UI: "Try stolen key" → ledger shows `refused · chain refused: BadPqSignature` on phone and laptop. No failed *tx hash*, because the refusal runs as an eth_call by design. | — | — | 0 |
| N8 | Scoped EVM window for the sentinel, state visible | **DONE** | `GET /qorechain/pqc/v1/evm_window/qor17f0n…syy`: live, `allowed_targets=[0x5a69…1f78]` only, `max_txs 120`, `max_value 12,000,000 uqor`, 17,280 blocks (opened 11118607, expires 11135887). The owner window is also scoped to the registry (60 txs / 8 QOR). The UI "Sentinel leash" card shows txs left, QOR left, minutes left and the target. README lists the same bounds (values, not raw query output). | — | — | 0 |
| N9 | Envelope library: canonical, ML-DSA-87, ordered fail-closed verify, stop always allowed | **DONE** (library) | `packages/envelope/src/verify.ts`: malformed → issuer key → signature → target → scope → stop-rule → time → nonce → quarantined → stale. 22 vitest pass, incl. "signature is checked before policy", "stale cache refuses motion", "full nonce store fails closed", "accepts stop when …", "still refuses a forged or out-of-scope stop". | (Integration gap: see T3) | — | 0 |
| N10 | Sentinel rules R1–R6 (+R7), decisions, batching, client-side cap | **DONE** | `packages/sentinel/src/rules.ts` (R1–R7, weighted score, decay, hysteresis), `authority.ts` (cap mirror, batching, escalation queue). 10 vitest pass, e.g. "crosses threshold … hysteresis", "no false positives from 2 minutes of pure fleet noise", "batches and never exceeds the cap per window". | — | — | 0 |
| N11 | Sim: deterministic seed, Web Worker, worm, A/B, stats (infected over time, time-to-containment, operational %) | **PARTIAL** | Test "same seed -> identical infection curve, states and positions". My independent re-run (seed 1, compromise R-007, 1,200 ticks ×2) produced identical series for both worlds. Runs in `sim.worker.ts`. A/B toggle on the same seed: laptop immune 56 healthy / 4 quarantined vs unprotected 1 healthy / 56 lost. HUD shows infected-over-time (both curves) and operational %. | **Time-to-containment is computed (`world.ts:343`) but never shown.** Patient zero in Simulation is picked with `Math.random()` (`sim.worker.ts:65`), so reloads differ (the two worlds still share it). A/B is a toggle, not side-by-side (allowed cut, AGENT §7). | Low | 0.5 |
| N12 | 3D works on phone + laptop; touch, bottom sheet, low-power, WebGL fallback | **PARTIAL** | Headless Chromium on the live URL at 390×844, 768×1024, 1440×900, live and sim: **0 console errors**. Bottom sheet (peek/half/full) present. No-WebGL run shows the static fallback text, no canvas. `webglcontextlost` handler at `Scene.tsx:174`. Auto low-power on `hardwareConcurrency≤4`, `prefers-reduced-motion`, `PerformanceMonitor.onDecline`. Screenshots in scratchpad `shots/`. | **No chain-status badge on mobile** (`StatusPill` only renders in desktop `TopBar`). **No manual low-power toggle** (spec'd). FPS not measurable: software GL gave 0–8 fps, which is meaningless. **No real phone tested** (CANNOT VERIFY). | Med | 1.0 + human phone test 0.5 |
| N13 | Public URL live, shell < ~3 s, no secrets in bundle | **PARTIAL** | `https://opsonin.up.railway.app` 200. Live asset hashes equal a fresh local build of HEAD (`index-CypLfo8F.js`, `three-TP_8fZbL.js`). Live bundle + `dist/` grep for `sk-`, `ANTHROPIC`, `PRIVATE_KEY`, `MNEMONIC`, `BEGIN`, 64-hex, bip39 runs: **clean** (only React's `__…INTERNALS_DO_NOT_USE…` string). | **Shell (h1 visible): 3.0 s laptop, 4.3 s tablet, 7.6 s phone cold** (one machine, headless Chromium, home connection, no 4G throttling profile). `server.mjs` sends **no gzip/brotli** (no `Content-Encoding`; 1.12 MB three.js + 237 KB index go out raw). `index.html` modulepreloads the three.js chunk, so the 3D is not deferred from the shell. | Med | 1.0 (+ redeploy) |
| N14 | Offline replay clearly labelled, uses **recorded real txs**, no fake hash | **PARTIAL** | Offline mode = "Simulation · no txs" badge (desktop). Ledger rows `local · simulation: not sent to chain`, no hash. Auto-fallback toast after 9 s if live is down (`data.ts:208`). No hash is invented anywhere: all 20 hashes the UI showed this session resolved on chain. | **Not built: replay of recorded real txs.** The fallback is a local simulation, not a replay. It is honestly labelled, so nothing is faked. | Low | 2–3 (or accept and document) |
| N15 | No keys/.env in history or bundle; `.env.example` exists | **DONE** | CI run `46754181616` (HEAD), gitleaks 8.18.4 over full history: "25 commits scanned … no leaks found". My `git grep` over every revision: only the 26 tx hashes above, all verified. `.env` never tracked (`git log --all -- .env` empty, `.gitignore` covers it). `.env.example` present. Bundle clean (N13). | — | — | 0 |
| N16 | LICENSE, README, featured image, one-command tests, deploy script | **PARTIAL** | `LICENSE` Apache-2.0 (GitHub detects `apache-2.0`). README present. Fresh public clone: `forge test` → 40/40 (forge auto-fetched `forge-std`). `scripts/deploy.ts` = unscoped hybrid window → deploy → enrol 300. | **Featured image: not in repo.** A draft `featured-live.png` (1280×720, 16:9, old UI) exists outside the repo in `%TEMP%\media`. `Assets/robotic-ui-refernce.webp` is untracked, 1504×984 (not 16:9) and a UI reference. **One command: no.** `pnpm test` runs vitest only; forge is separate. The deploy script does not open the scoped window (the services' `ensureWindow` does). | **High** (image is a hard requirement) | 0.75 |
| N17 | README honest limits (simulated, author-modelled worm, testnet, not real-time, latency, window expiry, demo-key release) | **PARTIAL** | README "Honest limits" 1–9 cover simulated robots, author-modelled worm, not real-time (~2–4 s), testnet/QCAI-only, server-side demo keys (owner in a separate service), no spending rules, no LLM, shared fleet auto-heal. | **Window expiry is not stated** (~5 h windows, re-opened by the services only while balances allow). | Low | 0.25 |
| N18 | Foundry tests; QCAI both stages, results linked | **DONE** | `forge test`: 40 passed, 0 failed, 0 skipped (also in CI). Opened `docs/audit/stage1-2026-12-01.png` and `stage2-…png`: both **85/100, risk MEDIUM, 4 findings**. `docs/AUDIT.md` answers each finding with a test. | — (note: both screenshots still list a **HIGH** finding, which AUDIT.md shows is a false positive. The stage-1 image is a full-desktop capture showing the Windows taskbar and a local path.) | Low | 0.25 (crop) |

### 2b. AI-Agents track rubric lines (CHAIN_NOTES: "scoped EVM window, smart-account spending rules, authenticated messaging")

| ID | Rubric line | Status | Evidence | Reason | Impact | Fix h |
|---|---|---|---|---|---|---|
| T1 | Scoped EVM window (tx/value/duration/target) | **DONE** | See N8. Also visible live in the UI. | — | — | 0 |
| T2 | Smart-account spending rules | **NOT BUILT** | No `MsgUpdateSpendingRules`/`abstractaccount` use anywhere in code. README limit 6 says so. CHAIN_NOTES §"Account abstraction" records only docs/SDK facts, **no spike was run**. | Time; never spiked. Decided not to implement (AGENT §11). | **High** (one of three named lines) | 3–5, unproven chain path |
| T3 | Authenticated messaging (PQ-signed envelopes) | **PARTIAL** | `@opsonin/envelope` is complete and tested (N9). | **No package or app imports it** (`grep @opsonin/envelope` → only its own package.json). The R1/R2/R3 rule hits in the demo come from synthetic sim telemetry, not from `verify()` rejections. The README row "Authenticated messaging → @opsonin/envelope" implies more than the demo shows. | **High** | 1 (demo script + README) to 3–4 (wire into sim) |

### 2c. Core code (§4)

| Path | Status | Notes |
|---|---|---|
| `contracts/src/FleetRegistry.sol` | **DONE** | `enroll`, `quarantine`, `ownerQuarantine`, `release`, `setSentinel` (PQ), `setCap` (PQ), `isQuarantined`, `fleetState`, `epoch`, `quarantineBudget`. Events `Enrolled`, `Quarantined`, `Released`, `SentinelRotated`, `CapChanged`. No proxy/upgrade path. 195 lines (README says "~210"). |
| Contract invariant tests | **DONE** | Restrict-only fuzz, bad sig/nonce/replay/chain/contract, cap, dead precompile, `test_epochStrictlyIncreasesOnEveryChange`. |
| `packages/envelope` | **DONE** | See N9. Not integrated (T3). |
| `packages/sentinel` | **PARTIAL** | Rules, hysteresis, batching, tx sender (`chain.ts` `call`: simulate → estimate → send) and `ensureWindow()` (query → re-open when low/expired; 26/27/28 via `classifyEvmWindowRejection` + "does not list" special case) are all present and running live. **The LLM report writer was NOT BUILT** (template only; cut per AGENT §11, stated in README). **Server code (`ensureWindow`, `windowReason`, escalation) has no tests.** |
| `packages/sim` | **DONE** | Seeded `Rng`, worm model, A/B worlds, worker-safe (`300 robots < 4 ms/tick` test). |
| `apps/web` | **PARTIAL** | R3F, `InstancedMesh`, membrane shader (`shaders.ts`), HUD, bottom sheet, auto low-power, context-loss overlay, tx log, A/B toggle (sim only). Missing: offline **replay**, manual low-power toggle, mobile chain badge. |
| `scripts/` | **PARTIAL** | `deploy.ts` (+enrol = seed-fleet), `spike0/01-register.ts` + `setup/` (register/fund). **`replay` NOT BUILT.** Deploy script has no scoped-window step. |
| `docs/` | **PARTIAL** | `CHAIN_NOTES.md`, `THREAT_MODEL.md`, `AUDIT.md` present. **`ROADMAP.md`, `DEMO_SCRIPT.md` NOT BUILT.** |
| CI | **PARTIAL** | Types, tests, build, forge, gitleaks, key-pattern grep: all green on HEAD. **No lint step.** Root `pnpm lint` calls `pnpm -r lint`, which no package defines. |

---

## 3. Judge-flow results (§3)

| # | Flow | Result | Notes |
|---|---|---|---|
| 1 | Open URL on phone + laptop; renders, HUD readable, no console errors, honest chain badge | **PARTIAL** | Laptop/tablet: renders, badge "qorechain-diana", 0 errors. Phone (390×844): renders, bottom sheet works, 0 errors, **but no chain badge at all** on mobile (only the "Live chain / Simulation" tabs). Cold phone load is 7.6 s to the title. Real devices: CANNOT VERIFY. |
| 2 | Compromise in Unprotected; infection spreads, stats climb | **PASS** (Simulation only) | Unprotected exists only in Simulation mode, via the toggle. Laptop: 56/60 lost. Tablet: 60/60 lost. |
| 3 | Same seed in Immune: contained, membranes, plain-English report per quarantine | **PASS** with caveat | Sim immune: 1–5 quarantined, 0 lost. **Live, clean single compromise:** H49 I0 Q11 at t+30 s (contained). Membrane shells visible in screenshots. Incident feed shows a template report per robot. **Caveat:** overlapping compromises (my phone + laptop runs, minutes apart) exhausted the 20/60-block cap. 46–51 of 60 robots ended up quarantined (ring at 13–15 %), mostly via **owner escalation** (10 `ownerQuarantine` txs vs 8 sentinel txs). Several judges at once will hit this. |
| 4 | Tx log: each quarantine with a clickable explorer link, pending → confirmed, links resolve | **PARTIAL** | Pending/confirmed badges work; links present; **20/20 hashes real**. But `txUrl()` omits `?network=testnet`, so **every link lands on "Transaction not found … This transaction is on Testnet. Open it on Testnet"**. With `?network=testnet` the page resolves. |
| 5 | Release: owner signs ML-DSA → contract verifies → robot resumes; real tx | **PASS** | UI release → `0x41e8…7eee` (phone) and `0x05fb…06ca6` (laptop), 20 robots each, 4,627 B signature, 20 `Released` events, counts recover. **The UI does not say the owner key is held by the demo's release service** (README limit 5 does; AGENT §5.4 asks for a UI label). |
| 6 | Attack: classical key / bad sig → fails visibly with reason | **PASS** | Ledger: `refused · attack · chain refused: BadPqSignature. Classical key alone cannot release.` "Widen the sentinel" (setSentinel/setCap) has no UI path, only tests. |
| 7 | Sentinel leash visible: window, authority budget, spending cap | **PARTIAL** | Window (txs / QOR / minutes / target) and authority budget (n/20, cap-reached + escalation button) are visible live. **Spending cap: not built.** In Simulation mode the leash card is replaced by text. |
| 8 | Repo path: clone, install, test, read contract, run deploy/replay from README | **PARTIAL** | Fresh clone of GitHub HEAD: `forge test` 40/40 (auto-fetches forge-std); README commands and test counts (22/12/10, 40) are accurate. **No replay script.** Deploy needs a funded PQ-registered account (documented). |
| 9 | Video ≤3 min with real tx hashes | **CANNOT VERIFY / NOT IN REPO** | No video file or link in repo or README. A draft exists outside the repo: `%TEMP%\media\opsonin-demo.mp4`, made by `apps/web/e2e/video.mjs`. It is 2:22, 1280×720 H.264, **no audio track**, with captioned scenes (compromise, same outbreak with Opsonin, real chain, BadPqSignature refusal, ML-DSA-87 release, honest limits). It was recorded on the **pre-redesign UI**, and one live frame shows the fleet at 10–18 % healthy with 54 quarantined (the D7 effect). I did not check frame by frame whether it shows readable tx hashes. **Owner: human.** |

---

## 4. Defects and misleading claims

**FAKED: none.** All 40 hashes in README, `deployments/`, `docs/CHAIN_NOTES.md`, `docs/spike0/results.json`, `docs/AUDIT.md` and the live UI resolve on `qorechain-diana`. That is 10 EVM + 7 Cosmos from the repo, 20 from the UI, and 3 auto-heal releases from `/health`. **STUBBED: none found.** No mocks outside tests. No hardcoded tx hashes in `apps/web/src`. `Math.random` appears only for cosmetic phase (`Fleet.tsx:60`) and patient-zero choice (`sim.worker.ts:65`, `live.ts:101`), never inside `packages/sim`.

| # | Where | Claim vs reality | Severity |
|---|---|---|---|
| D1 | UI tx/address links (`config.ts` `txUrl`, About link) | Every link opens the explorer's **Mainnet** view: "Transaction not found". It needs `?network=testnet`. | **High** (rubric "works as described") |
| D2 | README "How it maps" → *Authenticated messaging* | Implies the demo uses PQ envelopes. It doesn't: the library is unused, and the R1–R3 hits are synthetic. The About dialog says "Robots cache the on-chain quarantine set and refuse motion commands". That is the design, not demo behaviour. | **High** |
| D3 | Explorer on every EVM-lane tx (e.g. release `0x76db…`) | The explorer headline says **"Signature security: not quantum-safe … carries no post-quantum signature"**, because the ML-DSA-87 signature is in calldata and verified in-contract. The same page then adds "Post-quantum authorized window … Its use was limited in advance by a window opened with a post-quantum signature". Nothing in the README or UI pre-empts the headline. A judge clicking through will see "not quantum-safe" on the PQ release. | **High** (PQ correctness 20 %) |
| D4 | Incident text (`packages/sentinel/src/server/report.ts:15`) | "motion commands now refused **fleet-wide**". Wrong: refusal applies to the quarantined robot only. This text is also hashed on chain as `reasonHash`. | Med |
| D5 | README "Try it" | Says the badge reads "**● qorechain-diana live**" and buttons are "☣ Compromise a robot", "🗝 Try stolen classical key", "⬡ Release (ML-DSA-87)", "View: Immune ⇄ Unprotected". The UI shows "qorechain-diana" (no "live"), "Compromise a robot", "Try stolen key", "Release · ML-DSA-87", "View unprotected ⇄". On mobile there is no badge. | Med |
| D6 | UI release flow | No label that the owner's ML-DSA key is held by the demo release service (AGENT §5.4 asks for one). | Med |
| D7 | Live shared fleet | Overlapping compromises push 46–51/60 robots into quarantine, mostly by automatic owner escalation. Rate limit is per viewer (20 s), not fleet-wide. | Med |
| D8 | Web server | No compression; three.js preloaded in the shell. 7.6 s cold phone shell. | Med |
| D9 | Mobile HUD | No chain status badge; "How it works" and "Source" are not reachable on mobile. | Med |
| D10 | Submission artefacts | `AI_USAGE.md` untracked (absent on GitHub). No featured image or video in the repo or README. The outside-repo drafts (`%TEMP%\media`) show the old UI, and the video is silent. | **High** |
| D11 | README "FleetRegistry.sol (~210 lines)" | 195 lines. Harmless. | Low |
| D12 | README on-chain table | The release row frees R-000/R-005/R-051, not R-047 from the quarantine row. Both are real, but they don't tell one story. | Low |
| D13 | QCAI screenshots | Both show a HIGH finding (rebutted only in AUDIT.md). The stage-1 screenshot includes the Windows taskbar, browser chrome and a local local Downloads path. | Low |
| D14 | Root `package.json` `lint` | The script exists but does nothing (no package defines `lint`). CI has no lint. | Low |

---

## 5. What was not built, and why

| Item | Why (from AGENT.md §11, CHAIN_NOTES and code) |
|---|---|
| Smart-account spending rules (T2) | **Time and decision.** Listed as "Not implemented" in AGENT §11 and the README. CHAIN_NOTES holds only doc/SDK facts (`MsgUpdateSpendingRules`, `MsgExecuteEVM` does not use the window), and no spike was run. Wiring the sentinel through `MsgExecuteEVM` would bypass the scoped window, which made it a design conflict, not only a time cost. |
| Envelope integration into the demo (T3) | **Time / scope.** The library was built and tested on day 3, but the sim models "invalid command" as a telemetry event instead of running `verify()`. No record of a decision. It looks like an omission. |
| LLM incident reports | **Deliberate cut** (first in the AGENT §7 cut order). Template + `reasonHash` instead. Disclosed in README limit 7 and AI_USAGE. |
| Offline replay of recorded real txs (N14) | **Replaced** by a labelled local simulation plus auto-fallback. Not recorded as a decision. Honest, but it is not what the spec says. |
| Featured image | **Draft only, not shipped.** `%TEMP%\media\featured-live.png` (1280×720) was captured by `video.mjs` on 1 Dec, before the redesign. Not committed. |
| Video | **Draft only, not shipped.** A silent 2:22 capture exists outside the repo (1 Dec, pre-redesign UI). AGENT §11 lists the voice-over as an open hand task. Not uploaded or linked. |
| `scripts/replay`, `docs/ROADMAP.md`, `docs/DEMO_SCRIPT.md` | **Time.** No trace in the repo. |
| Manual low-power toggle, mobile chain badge, time-to-containment in HUD | **Omissions in the UI pass** (the redesign commit `324ad7f` moved the badge into the desktop-only `TopBar`). |
| CI lint | **Time.** Never added. |
| Side-by-side A/B, 300-robot browser mode, WebGPU | **Deliberate cuts** per AGENT §7/§11. Toggle kept. |

---

## 6. Fix plan for the remaining time

**~18.6 h remain** until 23:59 UTC (6.6 h to the 12:00 target). Ordered by judging impact ÷ effort. **[HUMAN]** = a person must do it. Every web or sentinel change needs a Railway redeploy **from a clean worktree** (`railway up` uploads the local tree, which currently contains untracked files).

| # | Fix | Hours | Owner |
|---|---|---|---|
| 1 | **Video**: re-run `apps/web/e2e/video.mjs` against the redesigned, fixed UI (after the explorer-link, mobile badge/key label and incident-wording fixes are deployed), add a voice-over, upload, and link it in README. If time is short, the fallback is the existing silent 2:22 draft plus a voice-over, but it shows the old UI. Record when nobody else is compromising the shared fleet. | 1.5–2.5 | agent re-record + **[HUMAN]** voice-over/upload |
| 2 | **Featured image** 16:9 ≥1200×675: re-running `video.mjs` also writes `featured-live.png` (1280×720) on the new UI. Alternatively, crop the 1440×900 live screenshot to 1440×810. Commit it (e.g. `docs/featured.png`) and reference it in README. Do **not** use `Assets/robotic-ui-refernce.webp`. | 0.3 | agent + human approve |
| 3 | **Commit `AI_USAGE.md`** and link it from README. | 0.1 | **[HUMAN approves wording]** |
| 4 | **Explorer links**: add `?network=testnet` to `txUrl` and the address link. Same for every explorer link in README. | 0.25 + redeploy | agent |
| 5 | **PQ-explorer note**: one README line and one UI tooltip on release rows: "explorer marks EVM-lane txs 'not quantum-safe'; the ML-DSA-87 signature is in calldata and checked by `pqcVerify` in the contract; the hybrid window-open tx is the PQ-signed envelope". Link B461… with `?network=testnet` (it shows "quantum-safe, verified on-chain"). | 0.3 | agent |
| 6 | **README truth pass**: badge/button labels (D5), envelope row reworded to "library + tests; not wired into the demo" (D2), window-expiry limit (N17), epoch→deadline note (N3), line count, quarantine/release pairing. | 0.5 | agent |
| 7 | **Authenticated messaging, minimal honest version**: a script (`scripts/envelope-demo.ts`) that signs a command envelope with ML-DSA-87, verifies it, then shows a forged, a replayed and an out-of-scope envelope rejected and a stop accepted while quarantined. Output pasted in README. (Full wiring into the sim is 3–4 h; not recommended today.) | 1.0 | agent |
| 8 | **Mobile chain badge + "demo owner key held by the release service" label** on the release button/ledger row. | 0.5 + redeploy | agent |
| 9 | **Incident wording**: "fleet-wide" → "for this robot". | 0.1 + sentinel redeploy | agent |
| 10 | **Fleet-wide compromise limit** (e.g. one live compromise per 60 s across all viewers, with a toast), so concurrent judges don't drive the fleet to 15 % operational. | 0.5 + redeploy | agent |
| 11 | **Compression + true lazy 3D**: gzip/brotli in `server.mjs`; stop modulepreloading three.js from the shell. | 1.0 + redeploy | agent |
| 12 | **Root one-command tests**: `"test": "pnpm -r test && cd contracts && forge test"`; mention it in README. | 0.2 | agent |
| 13 | **Time-to-containment** in the HUD; seeded patient zero in Simulation. | 0.5 + redeploy | agent |
| 14 | **Real-phone test** (iOS Safari + Android Chrome): load, compromise, release; note fps. | 0.5 | **[HUMAN]** |
| 15 | **Funding runway to 15 Dec**: owner 87.09 QOR, sentinel 98.60 QOR now. `ensureWindow` refuses to re-open below 2× window value (16 / 24 QOR). Claim faucet daily for both, or the live demo degrades to Simulation mid-judging. | 0.25/day | **[HUMAN]** |
| 16 | Crop the QCAI stage-1 screenshot to the report only. | 0.1 | **[HUMAN]** |
| 17 | `docs/ROADMAP.md` + `docs/DEMO_SCRIPT.md` (both largely exist inside AGENT.md §7/§9). | 0.5 | agent |
| 18 | CI lint step (or remove the dead `lint` script). | 0.3 | agent |
| 19 | Spending rules spike (T2): `MsgUpdateSpendingRules` on the sentinel account, record the tx + `fetchSpendingRules` output, explain why EVM-lane txs don't route through it. **Only if items 1–12 are done**; the chain path is unproven. | 3–5 | agent |
| 20 | Offline replay of recorded real txs (N14). Recommend **skip**; current labelling is honest. | 2–3 | — |
| 21 | **Portal submission** (repo, URL, video, image, `qor1` address, track). | 0.5 | **[HUMAN]** |

Items 1–12 + 14 + 21 total ≈ **8–9 h** (≈ 5.5 h agent, ≈ 2.5–3 h human). Record the video **after** items 4, 8 and 9 (explorer links, mobile badge/key label, incident wording) are deployed, so it shows the fixed links and labels.

---

## 7. Do-not-ship list (remove or relabel to stay honest)

1. **Explorer links without `?network=testnet`** (UI and README). They show "Transaction not found".
2. **README "Authenticated messaging → @opsonin/envelope" row** as written. Relabel as library-only, or ship the envelope demo script (fix #12).
3. **Incident text "motion commands now refused fleet-wide"**. Factually wrong.
4. **README "Try it" labels** ("● qorechain-diana live", emoji button names, "View: Immune ⇄ Unprotected"). They don't match the UI.
5. **The release flow without a "demo owner key held server-side" label** in the UI.
6. **`Assets/robotic-ui-refernce.webp`**. Do not commit it or use it as the featured image (third-party-looking UI reference, wrong aspect ratio).
7. **QCAI stage-1 screenshot** as is (desktop capture with taskbar and local path). Crop it.
8. **The About dialog line "Robots cache the on-chain quarantine set and refuse motion commands"**. Prefix it with "In the design," or "Gateways would…", since the demo does not run envelope verification.

---

## Appendix A: Evidence log (commands run this session)

- `pnpm -r test` → envelope **22/22**, sim **12/12**, sentinel **10/10** (0 skipped). `pnpm -r --if-present typecheck` → clean (5 projects).
- `forge test -vv` (local, and again in a fresh GitHub clone) → **40 passed, 0 failed, 0 skipped**.
- `gh run view 46754181616` (HEAD `79056e6`): jobs `secrets`, `ts`, `contracts` all success; gitleaks "25 commits scanned … no leaks found".
- `pnpm --filter @opsonin/web build` → identical asset hashes to the live site. dist + live bundle secret grep: clean.
- Chain checks (RPC `https://evm-testnet.qore.host`, REST `https://api-testnet.qore.host`, chainId 9800, head ≈ 11,126,711 at 04:27 UTC):

| Hash | Source | On-chain result |
|---|---|---|
| `0xf2e7…3faf` | README deploy | success, creates `0x5a69…1f78`, from owner |
| `0x2786…1b3a`, `0x9e14…28e3`, `0x816f…544d` | deployments enrol | success, 100 `Enrolled` each |
| `0x5667…4ed6` | README quarantine | success, from sentinel, `Quarantined(R-047, epoch 6)` |
| `0x76db…8f62` | README/AUDIT release | success, `release` with 4,627 B sig, 3× `Released` |
| `0xf0fa…89a5`, `0x131c…8497`, `0x6562…4005`, `0x6648…6a8a` | Spike 0 | success (deploy 676,529 gas; ping; valid/tampered `checkAndRecord`) |
| `B461…622A` | README hybrid | code 0, `MsgOpenEVMWindow` (unscoped, 900 blocks), PQCHybridSignature 4,627 B, alg 1 |
| `9700…AB0D`, `4DD4…1CA7`, `0C4B…1F8B` | CHAIN_NOTES hybrid | code 0, PQCHybridSignature 4,627 B, alg 1 (scoped window lists the Spike0 contract) |
| `1CB0…86DA`, `F0B7…4125`, `A3B3…C601` | CHAIN_NOTES register | code 0, `MsgRegisterPQCKeyV2` |
| 23 hashes (20 from the UI ledger this session + 3 from release `/health`) | live ledger + `/health` | all success: 8 `quarantine` by sentinel, 10 `ownerQuarantine` by owner, 5 `release` by owner with 4,627 B sigs |

- `pqcKeyStatus` (eth_call to `0x…0a02`): owner and sentinel both `registered=true, algorithmId=1, pubkey 2592 B, possessionProven=true`.
- Registry state at 04:27 UTC: owner `0x2A8C…a286`, sentinel `0xF25f…8344`, epoch 102, ownerNonce 15, cap 20 / 60 blocks.

## Appendix B: Audit footprint (disclosure)

Driving the live demo (two UI compromises, two UI releases, two stolen-key attempts, one controlled WebSocket compromise) generated real testnet txs on the shared fleet. Window counters observed during the audit, **including auto-heal releases and at least one other visitor** (the leash card showed 16/20 before my first compromise): sentinel `used_txs` 6 → 36 (+30), `used_value` 114,188 → 866,853 uqor (+0.75 QOR of fee budget). Owner `used_txs` 4 → 23 (+19), `used_value` 314,869 → 2,049,722 uqor (+1.73 QOR). Baseline 04:27 UTC, re-read 05:12 UTC. The fleet auto-healed to 60/60 before the controlled run. Stolen-key checks used `eth_call` only (no fees). Throwaway scripts and screenshots are in the session scratchpad (`chaincheck*.cjs`, `e2e-audit.mjs`, `shots/`, `explorer-*.png`), not in the repo. `pnpm --filter @opsonin/web build` regenerated the git-ignored `apps/web/dist/`, with asset hashes identical to the live site.
