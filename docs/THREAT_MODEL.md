# Threat model (v0.1, testnet demo)

**Goal:** a compromised or stolen credential must never be able to *widen* what robots may do. It may, at worst, *stop* them.

## Assets
- Robot motion authority (who may move which robot).
- The on-chain quarantine set in `FleetRegistry` (cached by gateways/robots).
- Keys: owner (secp256k1 + ML-DSA-87), sentinel (secp256k1 + ML-DSA-87), command issuers (ML-DSA-87 envelopes).

## Actions are split by direction
| Action | Effect | Who | Key needed |
|---|---|---|---|
| `quarantine` | restrict | sentinel | classical EVM key, **inside a scoped window**, ≤ 20 robots / 60 blocks |
| `ownerQuarantine` | restrict | owner | classical EVM key (restrict-only, no cap) |
| `enroll` | adds robots, grants nothing | owner | classical |
| `release` | widen | anyone may relay | **owner ML-DSA-87 signature** over chain id ‖ contract ‖ nonce ‖ deadline ‖ ids hash |
| `setSentinel`, `setCap` | widen | anyone may relay | **owner ML-DSA-87 signature** |
| motion command | widen | issuer | ML-DSA-87 envelope; refused if quarantined or cache stale |
| stop / safe_hold | restrict | issuer | ML-DSA-87 envelope; **always honoured**, even quarantined, stale, expired or replayed |

## Adversaries and outcomes
| Adversary | Can | Cannot |
|---|---|---|
| Steals the **owner's classical key** (e.g. a future quantum break of secp256k1, or a leak) | quarantine robots (DoS by stopping them) | release, rotate the sentinel, raise the cap: the contract requires the ML-DSA-87 key the chain holds for the owner (`registered && possessionProven`). Demonstrated live (`BadPqSignature`) |
| Steals the **sentinel's classical key** | call `quarantine` until the open window or the cap runs out | open/extend a window (needs the hybrid PQ signature), call any other contract (window `allowed_targets`), release anything, exceed 20 robots / 60 blocks |
| Steals the sentinel's **linked agent key** (account-abstraction lane, spike 2 Dec) | call `FleetRegistry.quarantine` as the sentinel, still under the contract cap, until the 24 h session expires or the sentinel revokes it | call anything else (refused: not in `allowed_evm_calls`), move more than 1 uqor (refused: spending limit), extend its own session or rules (owner-signed only) |
| Fully compromises the **sentinel server** (both its keys) | keep quarantining within the cap, reopen windows | release, rotate itself, touch the owner key (separate service). Owner rotates the sentinel with a PQ signature |
| Forges or replays **command envelopes** | nothing: signature, issuer, scope, time, nonce, quarantine and freshness are checked in that order, fail closed | |
| Replays a **signed release** | nothing: `ownerNonce` increments, message binds chain id, contract and deadline | |
| Disables the **PQC precompile** (or a node returns `0x`) | nothing widens: `QorePQC` treats empty/short/odd returns as invalid, so release fails closed | |
| Takes the **chain offline** | robots keep their cached quarantine set; after `maxStaleSec` only stop is accepted | |

## Known gaps (see README "Honest limits")
- Demo keys are server-side. The sentinel's PQ key sits with its classical key (needed to open windows). The owner key is in a separate service; production would sign on the owner's device.
- The release service exposes an `/escalate` endpoint (restrict-only, rate-limited) and auto-heals the shared demo fleet; a production owner would not auto-release.
- Smart-account spending rules are not implemented; limits come from the scoped window and the contract cap.
- No hardware attestation: R6 (firmware hash) is simulated.
