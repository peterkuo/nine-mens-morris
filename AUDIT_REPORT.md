# Nine Men's Morris (`v001`) — Quality Audit Report

Date: 2026-12-25

## 1. Six Quality Gates Summary

| Gate | Command / Scope | Result | Key Metrics |
| --- | --- | --- | --- |
| 1. Independent Reference Model Differential | `node --test tests/audit-differential.mjs` | **PASS** | 2,000 full games (>80,000 plies), `flying: true/false`, `drawLimit: 50/100`, 0 move/state/result mismatches |
| 2. Invariants & D4 / Auto16 Symmetry | `node --test tests/audit-invariants.mjs` | **PASS** | Board conservation, FEN & PGN round-trip, D4 (8) & Auto16 (16) exact move/eval invariance, 8/8 classics legal |
| 3. AI Tactics & `opponentLevel` | `node --test tests/audit-tactics.mjs` | **PASS** | L3–L6 1-move mill (place/move/fly), blockade mate, windmill, defensive block, `opponentLevel` monotonicity, L4–L6 5× determinism |
| 4. Isolated Targeted Mutation Testing | `node tools/audit-mutation.mjs` | **PASS** | **12/12 KILLED (100.0%)** in isolated temp sandbox |
| 5. P2P Fault Injection & Guard | `node --test tests/audit-p2p.mjs` | **PASS** | Duplicate, out-of-order, stale `matchId`, malformed packets rejected; `assist` / rule normalization verified |
| 6. `webapp-kit` Verify + Real Browser E2E | `node --test tools/verify.mjs` + Desktop `1280×800` & Mobile `390×844` | **PASS** | 18/18 `verify.mjs` PASS; 0 console/page/network errors; 0px horizontal overflow on Desktop & Mobile; QR `<svg>` rendered at `210×210px`; study/setup/import/eval/localStorage verified |

## 2. L1–L6 Calibration (`node tools/calibrate-levels.mjs`)

| Matchup (20 color-swapped games) | W / D / L | Score | Target | Status |
| --- | --- | --- | --- | --- |
| L2 vs L1 | 18 / 0 / 2 | **90.0%** | 65–92% | PASS |
| L3 vs L2 | 13 / 4 / 3 | **75.0%** | 65–92% | PASS |
| L4 vs L3 | 10 / 7 / 3 | **67.5%** | 65–92% | PASS |
| L5 vs L4 | 11 / 6 / 3 | **70.0%** | 65–92% | PASS |
| L6 vs L5 | 8 / 11 / 1 | **67.5%** | 65–92% | PASS |

- **Tactical Floor (L3–L6)**: 5/5 each (**0% blunder**)
- **Determinism (L4–L6, 5× repeat)**: **100%**
- **Latency P95**: L1 `0.1ms`, L2 `0.3ms`, L3 `0.1ms`, L4 `1.4ms`, L5 `9.6ms` (cap ≤ 400ms), L6 `116.4ms` (cap ≤ 1000ms)
