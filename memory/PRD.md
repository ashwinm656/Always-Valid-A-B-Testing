# PRD — Real-Time Causal Inference Engine for Streaming A/B Tests

## Problem Statement
Classical A/B tests (t-test, chi-square) assume a fixed sample size and a single look. Continuous
monitoring ("peeking") inflates false positives. Network interference between users (SUTVA violation)
also breaks standard A/B math. Build a system that ingests streaming experiment data, continuously
estimates the causal treatment effect while (1) staying valid under continuous monitoring and
(2) detecting network interference. Deliverable: a live dashboard with current effect, an always-valid
confidence interval, and an interference warning flag.

## Architecture
- Backend: FastAPI (`/app/backend/server.py`), NumPy. In-memory experiment store (seeded, deterministic).
  - `generate_dataset()` — simulates the 6-column schema (user_id, timestamp, treatment, converted,
    cluster_id, neighbor_treated_frac) for 3 variants with known ground truth.
  - `compute_snapshot()` — two-proportion estimate + naive z-test CI + **mSPRT always-valid CI**
    (Gaussian mixture over the effect, information-based).
  - `compute_interference()` — OLS `converted ~ treatment + neighbor_frac`; flags SUTVA when the
    neighbor coefficient is significant (|t|>3, p<0.01).
  - Endpoints: `POST /api/experiment`, `POST /api/experiment/{id}/advance`, `POST /api/experiment/{id}/reset`,
    `GET /api/experiment/{id}`, `GET /api/variants`.
- Frontend: React + Recharts + framer-motion, dark "quant terminal" theme. Polls `/advance` every ~350ms
  to simulate streaming. Components: Dashboard, EffectChart, PValueChart, LogFeed.

## Dataset Variants (ground truth)
- **Clean**: +2pp true lift, no interference → engine converges to +2pp, decision=winner.
- **Interference**: +1pp direct lift + cluster spillover → interference flag fires (t≈4.5).
- **Null**: 0 effect → naive peeking falsely crosses α; always-valid stays "no winner" (key chart).

## Implemented (2026-07-23)
- Full streaming simulator + mSPRT engine + interference detector + live dashboard. All 3 variants
  validated: clean→winner, null→naive crosses α while mSPRT does not, interference→SUTVA banner.
- Testing agent: 11/11 backend tests pass, frontend 100%.

## Backlog / Next
- P1: WebSocket transport instead of polling for smoother streaming.
- P1: Cluster-level randomization test as a second interference signal; per-cluster effect view.
- P2: CSV export of generated dataset + snapshot log; configurable base rate / lift / tau from UI.
- P2: Persist experiments (Mongo) so state survives backend restart.
- P2: GATE / spillover-adjusted (Hájek) estimator to report a de-confounded effect under interference.
