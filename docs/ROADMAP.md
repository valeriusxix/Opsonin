# Roadmap

Where Opsonin is (v0.1, the fest demo) and what comes next. Dates are targets, not promises.

## v0.1: demo (2 Dec 2026, shipped)
- `FleetRegistry` on `qorechain-diana`: restrict-only, rate-capped `quarantine`; `release`, `setSentinel` and `setCap` gated by the owner's ML-DSA-87 signature through `pqcVerify` (fail closed). Two-stage QCAI audit, 40 Foundry tests.
- Sentinel: deterministic rules R1–R7, authority cap mirrored client-side, batched quarantines from a scoped EVM window, owner escalation past the cap.
- Spending-rule leash proven on chain (agent key may only call `quarantine`, ≤ 1 uqor/day); see `docs/CHAIN_NOTES.md`.
- `@opsonin/envelope`: ML-DSA-87 command envelopes with ordered fail-closed verification; `scripts/envelope-demo.ts`.
- Browser demo: live chain, offline replay of recorded real txs, local A/B simulation.

## Right after submission (3–10 Dec)
- Tag `v0.1.0-demo` and keep that build deployable for the judging window (6–15 Dec) and any 48 h finalist change request.
- Keep the testnet accounts funded (faucet: 100 QOR / 24 h) so the live windows keep re-opening.
- Re-link the sentinel's agent key before its 24 h session expires when showing the spending-rule lane live.
- `scripts/replay` equivalent for testnet resets: `scripts/deploy.ts` re-deploys and re-enrols in one command; the web app falls back to the recorded replay meanwhile.
- `CONTRIBUTING.md`, issue templates, "good first issue" set.

## v0.2 (Dec–Jan): make it real for robotics people
- **ROS 2 adapter:** an `rclpy` / `rclcpp` node that verifies envelopes on a command topic or action goal and enforces quarantine from the cached epoch. Pair with SROS2: it secures the transport; Opsonin adds issuer-scoped, revocable, PQ-anchored authority. Demo in Gazebo or Webots before hardware.
- **Envelopes in the loop:** the simulated robots verify real envelopes, so R1–R3 come from `verify()` rejections instead of modelled telemetry.
- **Sentinel on the agent-key lane:** decide between the scoped-window EOA (today) and `MsgExecuteEVM` under a spending rule, or both (window for routine batches, agent key for a hot standby).
- Signed **firmware attestation** feeding R6.
- **LLM incident reports** (explain-only, no chain access, template fallback): planned in v0.1 and cut for time.
- Learned per-robot baselines for R4 (the model proposes; rules and the contract cap still decide).

## v0.3 (Q1 2027): hardware pilot
- One real rover with an envelope-verifying gateway on a Raspberry Pi and a real "stop on quarantine" path. Publish the measured revocation latency, whatever it is.
- One design partner (robotics club, warehouse-automation startup or university lab).

## Mainnet and standards
- Mainnet when the PQC precompiles are active there: re-deploy through `scripts/deploy.ts` with a chain config (parameters live in config, never in code).
- Publish the restrict-only / PQ-release pattern and the threat model as a short spec others can adopt.
- `FleetRegistry` stays non-upgradeable for v0.1; any future upgrade path must itself be PQ-gated.
