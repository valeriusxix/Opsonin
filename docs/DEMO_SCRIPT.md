# Demo script (≤ 3:00)

For the submission video and for anyone presenting the demo live. Everything shown in **Live chain** is a real `qorechain-diana` transaction; say so only on screens where it is true.

## Before recording
1. Check the services: `https://sentinel-production-bc015740.up.railway.app/health` and `https://release-production-b3c0fdb0.up.railway.app/health` return `ok: true`, `chain: online`, a live window with plenty of `remainingTxs`, and a calm fleet (`infected 0`, few quarantined).
2. The live fleet is shared: record when nobody else is starting outbreaks (the sentinel allows one outbreak at a time).
3. Explorer links open with `?network=testnet`. The explorer marks EVM-lane txs "not quantum-safe" because it only sees the classical tx signature; the ML-DSA-87 signature is in the calldata and checked by the contract. Say this if you show a release on the explorer, or show the hybrid window-open tx `B461…622A`, which the explorer marks "quantum-safe".
4. Automated capture of the same flow: `node apps/web/e2e/video.mjs <url> <outDir>` (silent; add the voice-over afterwards).

## Shot list
| Time | Screen | Say |
|---|---|---|
| 0:00 | **Simulation**, View unprotected. Compromise a robot. | "One compromised robot. Without an immune system the worm spreads robot to robot and the fleet is lost." |
| 0:25 | Toggle **View immune** (same seed, same patient zero). | "Same outbreak, same seed. A rules-based sentinel scores telemetry and quarantines infected robots. Time to containment: seconds." |
| 0:50 | **Live chain**. Compromise a robot; antibodies, membranes; Ledger rows go pending → confirmed. Click one link. | "Now on the real chain. Each quarantine is a transaction to FleetRegistry, sent from a scoped EVM window that can only call that contract." Point at the Sentinel leash card: window, authority 20 per 60 blocks, spending rule. |
| 1:10 | **Try stolen key**. Ledger: `refused · BadPqSignature`. | "A thief with the owner's classical key tries to release a robot. The contract refuses: release needs the owner's ML-DSA-87 signature, checked on chain by the pqcVerify precompile." |
| 1:30 | **Release · ML-DSA-87**. Ledger: confirmed, 4,627-byte signature. Robots rejoin. | "The owner signs with the post-quantum key. In this demo the key sits in a separate release service; in production it lives on the owner's device." |
| 1:55 | README: envelope demo output; spending-rule txs. | "Commands to robots travel in ML-DSA-87 envelopes: forged, replayed, out-of-scope or stale commands are refused, and stop is always honoured. The sentinel's agent key may only call quarantine." |
| 2:20 | README "Honest limits". | "Robots and the worm are simulated. Testnet only. The chain is not in the real-time loop: robots cache the quarantine set." |
| 2:45 | URL + repo. | "A stolen key can only stop robots. Only a post-quantum key can bring them back." |

## If the live chain is down
The app switches to **Offline replay** by itself: a recording of the live chain (real, already confirmed txs; nothing is sent), badge "Offline replay · <date>". Use it, and say it is a recording.
