# StagePass Backend Test & Coverage Report

**Suite:** `stagepass-backend` (`vitest run --coverage`, V8 coverage provider)  
**Test Run Status:** **6 / 6 test files passed — 53 / 53 tests passed**  
**TypeScript Build (`tsc`):** Passed (`0` errors)

---

## 1. Automated Test Suite Summary

| Test File | Scope | Passed | Failed |
|---|---|---:|---:|
| `tests/unit/AuthService.test.ts` | Registration, role secret enforcement, email normalization, rollback on DB failure, login & profile backfill | 10 | 0 |
| `tests/unit/EventService.test.ts` | Event CRUD, unique `eventCode`, upcoming filter, multi-criteria search (including inclusive date-only `endDate`), `addSeats` | 12 | 0 |
| `tests/unit/BookingService.test.ts` | Whole-number ticket checks, seat bounds, past-event guard, price snapshot, owner-only/pre-start/idempotent cancellation | 12 | 0 |
| `tests/unit/CosmosRepositories.test.ts` | Parameterized Cosmos SQL queries, `event_codes` reservation & rollback, `TransactionalBatch` + ETag `IfMatch` concurrency | 9 | 0 |
| `tests/unit/FirebaseAuthAdapter.test.ts` | Cloud & Auth Emulator endpoints, custom role claims, token verification, claim-failure rollback | 5 | 0 |
| `tests/integration/api.test.ts` | Express + Supertest HTTP contracts, Bearer auth, Admin RBAC, `/search` route ordering, JSON/404 errors | 5 | 0 |
| **Total** | | **53** | **0** |

> **Test Scope Note:** Automated unit and Express integration tests run with mocked Cosmos DB / Firebase SDKs and in-memory test doubles so the suite executes fast and deterministically without external network dependencies.

---

## 2. Code Coverage (`v8`)

| Metric | Covered | Total | Percentage |
|---|---:|---:|---:|
| **Statements** | 1,117 | 1,386 | **80.59%** |
| **Branches** | 252 | 304 | **82.89%** |
| **Functions** | 99 | 105 | **94.28%** |
| **Lines** | 1,117 | 1,386 | **80.59%** |

### Coverage by File

| File | % Stmts | % Branch | % Funcs | % Lines |
|---|---:|---:|---:|---:|
| `src/app.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/container.ts` | 0.00% | 0.00% | 0.00% | 0.00% |
| `src/application/AuthService.ts` | 100.00% | 96.15% | 100.00% | 100.00% |
| `src/application/BookingService.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/application/EventService.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/application/validation.ts` | 97.87% | 95.23% | 100.00% | 97.87% |
| `src/config/env.ts` | 0.00% | 0.00% | 0.00% | 0.00% |
| `src/domain/errors/DomainError.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/infrastructure/auth/FirebaseAuthAdapter.ts` | 77.16% | 70.96% | 77.77% | 77.16% |
| `src/infrastructure/clock/SystemClock.ts` | 0.00% | 0.00% | 0.00% | 0.00% |
| `src/infrastructure/cosmos/CosmosBookingRepository.ts` | 95.57% | 66.66% | 100.00% | 95.57% |
| `src/infrastructure/cosmos/CosmosDatabase.ts` | 0.00% | 0.00% | 0.00% | 0.00% |
| `src/infrastructure/cosmos/CosmosEventRepository.ts` | 81.43% | 64.51% | 100.00% | 81.43% |
| `src/infrastructure/cosmos/CosmosUserRepository.ts` | 92.45% | 53.33% | 100.00% | 92.45% |
| `src/infrastructure/cosmos/cosmosHelpers.ts` | 97.59% | 83.33% | 100.00% | 97.59% |
| `src/presentation/controllers/AuthController.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/presentation/controllers/BookingController.ts` | 82.35% | 70.00% | 100.00% | 82.35% |
| `src/presentation/controllers/EventController.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/presentation/middlewares/authMiddleware.ts` | 86.11% | 84.61% | 100.00% | 86.11% |
| `src/presentation/middlewares/errorHandler.ts` | 86.53% | 80.00% | 100.00% | 86.53% |
| `src/presentation/routes/authRoutes.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/presentation/routes/bookingRoutes.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/presentation/routes/eventRoutes.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/presentation/validators/schemas.ts` | 100.00% | 100.00% | 100.00% | 100.00% |

---

## 3. Live Azure Cosmos DB + Firebase Auth Verification

Verified manually against live **Azure Cosmos DB** (`stagepass-cosmos-2612`, database `stagepass_db`, `400 RU/s` shared throughput) and **Firebase Auth Emulator** (`127.0.0.1:9099`):

1. `npm run seed` created `admin@stagepass.dev`, `user@stagepass.dev`, and 4 future events (`CON-2027-01`, `CNF-2027-02`, `SPT-2027-03`, `THR-2027-04`).
2. Verified live HTTP flows: `GET /api/health`, `POST /api/auth/login` (admin & user), `GET /api/events`, `GET /api/events/search`, `POST /api/events/:id/book` (Cosmos DB `TransactionalBatch` seat decrement), `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` (seat restoration), and Admin `POST` / `add-seats` / `PUT` / `DELETE` lifecycle.
