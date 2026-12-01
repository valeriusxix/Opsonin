# QCAI audit: FleetRegistry

Two-stage QCAI audit (dashboard.qorechain.io → AI Audit), following the fest's workshop flow. The input is the single-file flattened contract [`docs/audit/FleetRegistry.flat.sol`](audit/FleetRegistry.flat.sol) (`FleetRegistry.sol` + `lib/QorePQC.sol`). Setting: **Ethereum (EVM/Solidity)**; the "QoreChain" setting targets CosmWasm, which cannot be uploaded on QoreChain today (see below).

## Stage 1: 1 Dec 2026, 16:06 (UTC+1)

Report: [`audit/stage1-2026-12-01.png`](audit/stage1-2026-12-01.png). **Score 85/100, risk MEDIUM, 4 findings.** Line numbers refer to the flattened file.

| # | Severity | Finding | Response | Evidence |
|---|---|---|---|---|
| 1 | High | "Missing access control on owner nonce increment" (line 140): move `++ownerNonce` into the success path of signature verification | **Already the case; no change.** `_consumeOwnerSig` increments the nonce on the line *after* `if (!QorePQC.verifyFor(owner, pqSig, message)) revert BadPqSignature();`, so any failed check reverts the whole transaction and the nonce cannot move. Line 140 is `ownerQuarantine`, which never touches the nonce. An attacker therefore cannot burn the nonce to invalidate a pending signed release | `test_qcai1_nonceOnlyIncrementsOnValidSignature` (3 forged releases + forged `setSentinel` / `setCap` + `ownerQuarantine` leave `ownerNonce == 0`; one valid signature makes it 1); `test_qcai1_attackerCannotInvalidatePendingRelease` |
| 2 | Medium | "Potential overflow in window start calculation" (line 74): check `block.number + windowBlocks` | **No overflow possible; no change.** The roll-over check is computed in `uint256` (`block.number >= uint256(windowStart) + windowBlocks`), and all arithmetic is Solidity 0.8 checked (an overflow would revert, never wrap). `windowStart` is a `uint64` block number; the `uint64` sum in the `quarantineBudget` view could only overflow beyond block 1.8·10¹⁹ (≈ 5·10¹¹ years at 1 s blocks) | `testFuzz_qcai2_windowArithmeticNoOverflow` (256 runs, `windowBlocks` up to `type(uint32).max`, block numbers up to `type(uint64).max − 2³²`) |
| 3 | Low | "Replay protection" (line 140): increment the nonce only on success | **Same root as #1; already the case.** Replay is prevented by the signed bytes themselves: `domain ‖ chainid ‖ address(this) ‖ ownerNonce ‖ deadline ‖ keccak256(ids)`, verified raw by `pqcVerify` | `test_releaseReplayFails`, `test_releaseBoundToIds`, `test_releaseBoundToChainAndContract`, `test_releaseExpired` |
| 4 | Info | "No ERC interface implementation" | **Not applicable.** `FleetRegistry` is not a token or NFT; no ERC standard describes a quarantine registry | n/a |

Because no Stage 1 finding required a code change, the deployed contract `0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78` is unchanged and the Stage 2 input is the same flattened file.

## Stage 2: 1 Dec 2026, 19:37 (UTC+1)

Report: [`audit/stage2-2026-12-01.png`](audit/stage2-2026-12-01.png). Same input and setting. **Score 85/100, risk MEDIUM, 4 findings**: three repeat Stage 1 and one is new.

The cited line numbers do not match the flattened file (line 63 is the `Robot` struct, 94 an `error` declaration, 154 the `continue` in the quarantine loop), so each finding was checked against the code it describes, not the line it cites.

| # | Severity | Finding | Response | Evidence |
|---|---|---|---|---|
| 1 | High | Owner nonce increment (repeat of Stage 1 #1) | Unchanged: the nonce moves only after a successful `pqcVerify`; a failed check reverts the transaction | `test_qcai1_nonceOnlyIncrementsOnValidSignature`, `test_qcai1_attackerCannotInvalidatePendingRelease` |
| 2 | Medium | Window start overflow (repeat of Stage 1 #2) | Unchanged: `uint256` comparison, checked arithmetic | `testFuzz_qcai2_windowArithmeticNoOverflow` |
| 3 | Low | **New:** "Inconsistent nonce usage in events": `Released`, `SentinelRotated` and `CapChanged` emit `ownerNonce - 1` | **By design; no change.** The event records the nonce *the consumed signature was made over* (the pre-increment value). An indexer can therefore match every event to exactly one signed message (`releaseMessage(ids, deadline)` at that nonce). Emitting the post-increment value would point at the *next*, not-yet-signed message | `test_qcai2s3_eventsCarryTheSignedNonce` (first release emits 0, second 1, rotation 2; `ownerNonce` ends at 3) |
| 4 | Info | No ERC interface (repeat) | Not applicable | n/a |

**Outcome:** every Stage 1 finding is handled (proven by tests or explained), and the only new Stage 2 item is a documented design choice, now locked by a test. No finding required a contract change, so the deployment `0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78` is the audited code. Total: 40 Foundry tests.

## Post-quantum design (why "Quantum readiness: not scored")

For Solidity the QCAI quantum rating is not scored, as expected: on QoreChain the ML-DSA-87 verification is done by the chain, through precompiles, not by contract bytecode.

- **Widening actions are PQ-gated.** `release`, `setSentinel` and `setCap` require an ML-DSA-87 (FIPS 204) signature from the owner. The contract fetches the owner's public key from the chain's own registry (`pqcKeyStatus`, `0x…0a02`) and trusts it only if `registered && possessionProven && algorithmId == 1 && len == 2592`; it then calls `pqcVerify` (`0x…0a01`) over the raw message bytes.
- **Fail closed.** Both precompiles are called with low-level `staticcall` and exact return-length checks (`lib/QorePQC.sol`), because an inactive precompile returns empty data without reverting. A dead or misbehaving precompile makes every widening action fail. Tested in `QorePQC.t.sol` and `test_deadVerifyPrecompileFailsClosed`, `test_deadKeyStatusFailsClosed`, `test_keyWithoutPossessionProofRejected`.
- **Restricting actions are classical on purpose.** `quarantine` (sentinel, rate-capped) and `ownerQuarantine` (owner) only stop robots, so a stolen or quantum-broken classical key can at worst stop the fleet, never free it.
- Verified live on `qorechain-diana` (see [CHAIN_NOTES](CHAIN_NOTES.md)): release tx `0x76dbc85825cddd7628a0a1dcf6cfae6f39ebf4d2bfcd7ae7ea8b191ee9068f62` carried a 4,627-byte ML-DSA-87 signature verified in-contract; a forged signature from the owner's address reverts with `BadPqSignature`.

## Not covered by an AI audit
This is not a human audit. No production-safety claim is made; the contract is testnet-only and non-upgradeable for v0.1. Threat model: [THREAT_MODEL.md](THREAT_MODEL.md).
