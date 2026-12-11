# StagePass Backend Test, Concurrency & Coverage Report

**Suite:** `stagepass-backend` (`vitest run --coverage`, V8 coverage provider)  
**Test Run Status:** **11 / 11 test files passed — 76 / 76 tests passed**  
**TypeScript Build (`tsc`):** Passed (`0` errors)

---

## 1. Automated Test Suite Summary

| Test File | Scope | Passed | Failed |
|---|---|---:|---:|
| `tests/unit/AuthService.test.ts` | Registration, role secret enforcement, email normalization, rollback on DB failure, login & profile backfill | 10 | 0 |
| `tests/unit/EventService.test.ts` | Event CRUD, versioning (`version`/`metadataVersion`/`scheduleRevision`), metadata safety, archiving, timezone search, idempotent `addSeats` | 17 | 0 |
| `tests/unit/BookingService.test.ts` | Ticket validation, exact conflict details, contention retries, `requestKey` idempotency, quote/schedule guards, mid-retry clock check, archived cancellation | 18 | 0 |
| `tests/unit/CosmosRepositories.test.ts` | Parameterized SQL, `event_codes` uniqueness, `TransactionalBatch` + `BOOKING_INTENT` + `INVENTORY_EVENT` outbox, archiving, `CosmosInventoryOutbox` | 10 | 0 |
| `tests/unit/CloudJwtAuthAdapter.test.ts` | Cloud JWT + scrypt password hashing, profile preservation, token verification | 1 | 0 |
| `tests/unit/FirebaseAuthAdapter.test.ts` | Cloud & Auth Emulator endpoints, custom role claims, token verification, claim-failure rollback | 5 | 0 |
| `tests/unit/PaymentHoldService.test.ts` | 5-min escrow `HOLD` acquisition, expired-hold reclaim, ETag-guarded cleanup isolation (Scenarios 23–24), delayed-capture `REFUND_PENDING` obligation (Scenario 25), and `gatewayEventId` settlement deduplication (Scenario 26) | 2 | 0 |
| `tests/unit/RealEventFeedImporter.test.ts` | Live external conference (`confs.tech`) and sports (`espn.com`) ingestion with future-date and duplicate guards | 1 | 0 |
| `tests/integration/api.test.ts` | Express + Supertest HTTP contracts, Bearer auth, Admin RBAC, `Idempotency-Key` recovery, conflict details, `/changes`, archived cancel | 6 | 0 |
| `tests/integration/concurrencyAndLive.test.ts` | Multi-instance barrier races (`1` seat, `2` seats, `3`-for-`2`), crash-before/after-commit recovery, SSE delivery (zero PII), double-cancel race, concurrent cancel+buy, concurrent admin `eventCode` collision, `50`-for-`10` surge balance | 5 | 0 |
| `tests/integration/paymentHoldsAndSync.test.ts` | HTTP Admin RBAC on `POST /api/events/sync-live`, hold acquisition/release, and UPI gateway settlement flow | 1 | 0 |
| **Total** | | **76** | **0** |

> **Test Scope Note:** Unit tests and `api.test.ts` / `concurrencyAndLive.test.ts` run against deterministic mocked Cosmos/Firebase adapters and an atomic ETag-enforcing shared store across two Express instances. Live cloud persistence and contention timings were additionally measured separately against real Azure Cosmos DB (Section 3).

---

## 2. Code Coverage (`v8`)

| Metric | Percentage |
|---|---:|
| **Statements** | **73.49%** |
| **Branches** | **74.33%** |
| **Functions** | **88.20%** |
| **Lines** | **73.49%** |

### Key Module Breakdown

| Module | % Lines | % Branch | % Funcs |
|---|---:|---:|---:|
| `src/app.ts` | 100.00% | 100.00% | 100.00% |
| `src/application/AuthService.ts` | 100.00% | 96.15% | 100.00% |
| `src/application/EventService.ts` | 100.00% | 97.67% | 100.00% |
| `src/application/BookingService.ts` | 93.37% | 86.27% | 100.00% |
| `src/application/PaymentHoldService.ts` | 78.11% | 56.25% | 100.00% |
| `src/application/bookingGuards.ts` | 100.00% | 71.42% | 100.00% |
| `src/application/concurrency.ts` | 92.00% | 90.90% | 100.00% |
| `src/application/inventoryEvents.ts` | 100.00% | 80.00% | 100.00% |
| `src/application/validation.ts` | 93.12% | 88.37% | 100.00% |
| `src/domain/errors/DomainError.ts` | 100.00% | 100.00% | 100.00% |
| `src/infrastructure/feeds/RealEventFeedImporter.ts` | 95.49% | 56.75% | 83.33% |
| `src/infrastructure/cosmos/CosmosBookingRepository.ts` | 94.30% | 66.66% | 100.00% |
| `src/infrastructure/cosmos/CosmosInventoryOutbox.ts` | 86.95% | 77.77% | 100.00% |
| `src/infrastructure/cosmos/CosmosUserRepository.ts` | 92.45% | 53.33% | 100.00% |
| `src/infrastructure/live/LiveAvailabilityHub.ts` | 70.23% | 83.33% | 63.63% |
| `src/presentation/controllers/*` | 89.63% | 75.00% | 93.33% |
| `src/presentation/middlewares/errorHandler.ts` | 100.00% | 93.33% | 100.00% |
| `src/presentation/routes/*` & `validators/schemas.ts` | 100.00% | 100.00% | 100.00% |

---

## 3. Live Azure Cosmos DB Contention & Latency Benchmark

Executed via `npx tsx src/scripts/benchmarkContention.ts` against:
* **Network & Environment:** Local Express server (`http://localhost:5000`, Node v22.19.0) connecting over broadband HTTPS to **Azure Cosmos DB `stagepass-cosmos-2612` (Central India, `400 RU/s` Free Tier shared database throughput)** + local Firebase Auth Emulator (`127.0.0.1:9099`).

### A. 20 Concurrent 1-Ticket Races (`n = 20` trials, 2 buyers per 1 remaining ticket)
* **Correctness:** **20 wins (`201`)**, **20 conflicts (`409`)**, **0 errors/timeouts** (`100%` mutual exclusion).
* **Conflict Response Latency (losing buyer HTTP request → `409` JSON):**
  * `p50`: **207.44 ms**
  * `p95`: **345.08 ms**
  * `p99`: **519.04 ms**
  * `max`: **519.04 ms**
  * Missed `250 ms` target: **5 / 20** (attributable to local-to-Central-India internet RTT + second read/retry hop after ETag `412`).
* **Live SSE Availability Delivery (`GET /api/events/:id/stream` observer):**
  * `p50`: **51.69 ms**
  * `p95`: **112.38 ms**
  * `p99`: **197.09 ms**
  * `max`: **197.09 ms**
  * Missed `500 ms` target: **0 / 20**.

### B. 50 Concurrent 1-Ticket Requests Against 10 Available Tickets (`n = 50` simultaneous requests)
* **Outcomes:** **`201 Created`: 10**, **`409 Conflict`: 40**, **errors/timeouts: 0**.
* **Inventory Balance:** Remaining seats = **`0`**, confirmed tickets = **`10`** (`10 + 0 = 10`).
* **End-to-End Request Latency under 50-way Contention (`400 RU/s` shared Cosmos DB):**
  * `p50`: **1650.27 ms**
  * `p95`: **2126.19 ms**
  * `p99`: **2130.08 ms**
  * `max`: **2130.08 ms**
