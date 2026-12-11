# StagePass Full-Stack Test, Concurrency & Live E2E Report

This report covers the complete **StagePass** verification suite across backend (`stagepass-backend`), frontend (`stagepass-frontend`), live **Azure Cosmos DB** load/contention benchmarks, and a **3-browser live Chrome E2E race proof**.

---

## 1. Automated Backend Suite (`backend/`)

Command: `cd backend && npm run test:coverage`
* **Result:** **11 / 11 test files passed — 76 / 76 tests passed** (`tsc --noEmit`: `0` errors)
* **Coverage (`v8`):** **73.49% Statements/Lines**, **74.33% Branches**, **88.20% Functions** (`91.97%` across `src/application/`)

*(Per-file breakdown in [`docs/test-report/backend-test-report.md`](backend-test-report.md).)*

---

## 2. Automated Frontend Suite (`frontend/`)

Command: `cd frontend && npm run test:coverage && npm run build`
* **Result:** **2 / 2 test files passed — 10 / 10 tests passed** (`vite build`: `0` errors)
* **Coverage (`v8`):** **79.22% Statements/Lines**, **67.72% Branches**, **45.91% Functions** (`85.35%` across `src/components/`)

| Test File | Scope | Passed | Failed |
|---|---|---:|---:|
| `tests/unit/liveSync.test.js` | Ordered SSE updates (`V + 1`), duplicate skip (`<= V`), out-of-order reload (`v43` before `v42`), buffer-before-snapshot reconciliation, immediate `409` conflict details patching | 4 | 0 |
| `tests/components/StagePassUI.test.jsx` | Disabled `Sold Out`/`Event Started` controls, venue timezone display, invalid quantity blocking (`1.5`, `> available`), `PRICE_CHANGED` quote confirmation, Wi-Fi drop `"Checking your booking"` recovery via `requestKey`, `MyBookings` cancel isolation, Admin inline duplicate `eventCode` error + `METADATA_CONFLICT` reload, `401` expired checkout resume & account-switch isolation, plus Card/UPI Hold creation & `/pay/:holdId` mock gateway settlement redirect | 6 | 0 |

---

## 3. Live 3-Browser Chrome E2E Proof (`threeBrowserProof.mjs`)

Command: `cd frontend && node tests/e2e/threeBrowserProof.mjs` (against live Vite `http://localhost:5173`, Express `http://localhost:5000`, Firebase Auth Emulator `127.0.0.1:9099`, and **Azure Cosmos DB `stagepass-cosmos-2612`**):

* **Test Flow:**
  1. Admin creates a 1-ticket event (`E2E-69841`).
  2. **3 independent Chrome browser contexts** open the event page:
     * **Rahul** (active buyer),
     * **Meera** (SSE stream held stalled via Playwright route so her screen stays stale showing `1` seat left),
     * **Viewer** (passive observer on SSE).
  3. **Rahul** clicks *Proceed to Pay* → creates a 5-minute atomic escrow hold in Cosmos DB and redirects to Hosted Payment Gateway (`/pay/:holdId`).
  4. **Viewer** updates automatically in place from `1` → **`Sold Out`** without refreshing (`805 ms` from Rahul's browser click across Azure Central India + SSE + React redraw).
  5. **Meera** submits from her stale screen → receives definitive `409` conflict **`"This event has sold out."`** and updates to `Sold Out` immediately (`377 ms` round-trip).
  6. **Rahul** completes his simulated **UPI payment** on `/pay/:holdId` (`Paid · UPI`), verifies his confirmed receipt in *My Bookings*, and cancels → **Viewer** sees availability restore back to `1` live; Admin removes the temporary show cleanly.

---

## 4. Live Azure Cosmos DB Contention & Throughput Benchmark (`benchmarkContention.ts`)

Command: `cd backend && npx tsx src/scripts/benchmarkContention.ts` (local Express → Azure Cosmos DB `Central India`, `400 RU/s` Free Tier shared):

* **20 x 1-Ticket Concurrent Races:** **20 wins (`201`), 20 conflicts (`409`), 0 errors**.
  * Conflict latency: `p50 = 207.44 ms`, `p95 = 345.08 ms`, `p99 = 519.04 ms` (`5 / 20` missed `250 ms` target due to local-to-Central-India internet RTT + ETag retry hop).
  * SSE delivery latency: `p50 = 51.69 ms`, `p95 = 112.38 ms`, `p99 = 197.09 ms` (**0 / 20** missed `500 ms` target).
* **50 Simultaneous 1-Ticket Requests vs. 10 Tickets:** **10 confirmations (`201`), 40 sold-out conflicts (`409`), 0 errors, `0` seats left** (`p50 = 1650.27 ms`, `p95 = 2126.19 ms`, `p99 = 2130.08 ms`).
