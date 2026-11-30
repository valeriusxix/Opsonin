# Opsonin

**A fleet immune system on QoreChain.** *A stolen key can only stop robots. Only a post-quantum key can bring them back.*

Status: work in progress for the QoreChain "Build Before Q-Day" developer fest (Post-Quantum AI Agents track). Testnet: `qorechain-diana`.

- Spec: [AGENT.md](AGENT.md)
- Verified chain facts: [docs/CHAIN_NOTES.md](docs/CHAIN_NOTES.md)

Every hash below is a real qorechain-diana transaction. The demo URL and the video will be added when they exist.

## Testnet deployment (qorechain-diana, EVM chain 9800)

| What | Value |
|---|---|
| FleetRegistry | `0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78` |
| Deploy tx | `0xf2e7ca4c049fbac1e80660432df9b7f16d82310108e513e1783419d1c6653faf` (block 11048602) |
| Owner (PQ-registered, ML-DSA-87) | `qor192xrlfhng0l36pdz5jjud3x25lde3g5xksvyxe` / `0x2A8C3fA6f343ff1D05A2A4a5c6c4Caa7dB98a286` |
| Sentinel (PQ-registered) | `qor17f0njzu3j9tskqrhtyum2u8y30gntq6y2rwsyy` / `0xF25f390B9191570b00775939B570E48BD1358344` |
| Sentinel cap | 20 quarantines per 60 blocks |
| Fleet | 300 robots enrolled (3 txs, see `deployments/qorechain-diana.json`) |
| Hybrid-signed tx (secp256k1 + ML-DSA-87) | `B461BB3173814711B8E9D85241D0F6C8777B80E31C8CB35B5758503361E8622A` (`MsgOpenEVMWindow` before the deploy) |

Explorer: https://explore.qore.network (switch to Testnet). Spike 0 evidence: [docs/CHAIN_NOTES.md](docs/CHAIN_NOTES.md#spike-0-result-25-nov-2026-pass-no-fallback-needed).

## Honest limits
1. Robots are **simulated**. No physical hardware in the demo.
2. The worm is **author-modelled**, inspired by public reports (Unitree credential flaws, BLE injection, DDS/ROS 2 unauthenticated topics). It is not a real exploit and we ship no exploit code.
3. On-chain quarantine is **not real-time**. Safety comes from cached epochs and fail-safe defaults.
4. Testnet only. Not audited beyond QCAI. No production-safety claim.
5. "Agent leash" is a crowded category. Our difference is the **restrict-only / PQ-release asymmetry applied to physical fleets**.

## License
Apache-2.0. See [LICENSE](LICENSE).
