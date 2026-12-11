# StagePass — Event Ticket Booking System

StagePass is an Event Ticket Booking System built for the **TDD Kata: Event Ticket Booking System** and hardened for real-world concurrent ticket sales, failure recovery, and live availability streaming. It follows **Test-Driven Development (Red-Green-Refactor)**, **SOLID** architecture, and strict separation between domain logic, application services, persistence adapters, and HTTP/SSE transport.

> **Current Workspace Status:** The **Backend REST & SSE API**, **Azure Cosmos DB + Firebase Auth integration**, **concurrency/failure-recovery proofs**, and **automated test suite (`71/71` passing)** are complete and verified live. The **React + Tailwind frontend SPA** and UI **screenshots** are intentionally deferred (not implemented yet per user instruction).

---

## Architecture & Tech Stack

### Backend (`backend/`)
* **Runtime & Framework:** Node.js, TypeScript, Express, Zod
* **Database:** Azure Cosmos DB (NoSQL API via `@azure/cosmos`)
  * `users` container (partition key `/id`)
  * `events_bookings` container (partition key `/eventId`) storing `EVENT`, `BOOKING`, `BOOKING_INTENT`, `SEAT_ADD_INTENT`, and `INVENTORY_EVENT` (transactional outbox) documents in the same logical partition so inventory changes, receipts, idempotency keys, and outbox events commit **atomically via Cosmos DB `TransactionalBatch` + ETag (`IfMatch`)**
  * `event_codes` container (partition key `/id`) enforcing global case-insensitive `eventCode` uniqueness across concurrent admins
* **Live Availability:** Server-Sent Events (`GET /api/events/stream`, `GET /api/events/:id/stream`) + ordered catch-up (`GET /api/events/:id/changes?sinceVersion=V`) backed by `LiveAvailabilityHub` and `OutboxDispatcher` (public-only payload; zero PII)
* **Authentication & RBAC:** Firebase Authentication (`firebase-admin` + Identity Toolkit REST API) issuing JWT ID tokens with custom `role` claims (`user` | `admin`), supporting both cloud Firebase projects and the local **Firebase Auth Emulator**
* **Testing:** Vitest, Supertest, V8 Coverage

### Layered Structure (`backend/src/`)
```text
backend/src/
├── domain/          # Pure entities (User, Event, Booking, InventoryChangeEvent), typed DomainErrors, port interfaces
├── application/     # AuthService, EventService, BookingService, retryOnConcurrency, validation & outbox helpers
├── infrastructure/  # Cosmos DB repositories, CosmosInventoryOutbox, LiveAvailabilityHub, FirebaseAuthAdapter, SystemClock
├── presentation/    # Express routes, controllers, JWT/RBAC middleware, Zod schemas, errorHandler
├── config/          # Environment loader (env.ts)
├── scripts/         # Database seeder (seed.ts) & live contention benchmark (benchmarkContention.ts)
├── container.ts     # Dependency injection composition root
├── app.ts           # Express app factory
└── server.ts        # HTTP/SSE entrypoint
```

---

## Implemented vs. Design-Only Capabilities

### Implemented & Proven (Quantity-Based Events)
* **PDF Core Contract Preserved:** All 11 PDF endpoints (`register`, `login`, `GET/POST/PUT/DELETE /api/events`, `/search`, `/book` accepting `{"tickets":2}`, `/add-seats` accepting `{"seats":50}`, `/api/bookings/me`, `/api/bookings/:id/cancel`) + `GET /api/health` and `GET /api/events/:id`.
* **Contention & Inventory Version Safety:** Optimistic ETag `IfMatch` concurrency with `retryOnConcurrency` so two 1-ticket buyers racing on 2 seats **both succeed**, while racing on 1 remaining seat gives **exactly 1 win and 1 `"This event has sold out."`** (`409` with live `details`).
* **Idempotency & Crash Recovery:** `requestKey` / `Idempotency-Key` stored atomically inside the same `TransactionalBatch` (`BOOKING_INTENT` scoped by `userId` for bookings, `SEAT_ADD_INTENT` for `add-seats`), plus `GET /api/bookings/me?requestKey=...` recovery and parameter-mismatch rejection (`409`).
* **Quote, Schedule & Start-Time Guards:** Optional `expectedPrice` & `expectedScheduleRevision` validation, `clock.now()` re-checked after contention wait, `metadataVersion` protection preventing stale admin edits from overwriting live sales, and `scheduleRevision` bump on price/venue/date changes.
* **Archived Shows with Existing Bookings:** Removing an event with existing bookings archives it (`status: 'archived'`), hides it from discovery/sales, releases its `eventCode`, and lets ticket holders cancel before start.
* **Venue Time Zone Search & Display:** `venueTimeZone` on events and timezone-aware `startDate`/`endDate` day boundaries in `GET /api/events/search`.
* **Live Availability Outbox & Catch-Up:** Durable `INVENTORY_EVENT` outbox written atomically inside `TransactionalBatch`, SSE streams (`/stream`), and `/changes?sinceVersion=V` recovery.

### Design-Only Examples (Not Built in This Quantity-Based Repo)
The following scenarios from Section 4 / numbered-seat examples in the real-world specification are **architectural design examples only** (no numbered seat-map entity or online payment gateway exists in the current codebase):
* **Numbered Seat Maps (`F8`, `F7–F9`):** Would extend `events_bookings` (partition `/eventId`) with durable `SEAT_ALLOC` documents (`id = seat_${showId}_${seatLabel}`) created/replaced in consistent sorted order inside a single `TransactionalBatch` alongside `BOOKING` and `INVENTORY_EVENT`.
* **Payment Holds, Expiry Cleanup & Provider Webhooks (Scenarios 23–26):** Would persist short-lived `HOLD` documents (`holdId`, `owner`, `expiresAt`, `seatIds`/`tickets`) in `events_bookings`; cleanup timers check matching `holdId` + ETag so an expired timer never clears a newer buyer's hold; payment webhooks deduplicate on provider event ID and persist a `REFUND_OBLIGATION` outbox record if captured after hold expiry.
* **Async Ticket Email Delivery, Counter Sync, Surge Queue & Gate QR Scanning (Scenarios 27–30):** Booking confirmation commits before queuing a `DELIVERY_JOB` outbox item; external box-office channels route through the same Cosmos `TransactionalBatch` authority; per-event token-bucket queue bounds concurrent checkout load; individual ticket admission records (`ADMISSION_${id}`) transition atomically from `issued` → `redeemed` on first online scan.

---

## REST API Reference

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check (`{ status: "ok" }`) |
| `POST` | `/api/auth/register` | Public | Register a customer (`adminSecret` grants `admin` role) |
| `POST` | `/api/auth/login` | Public | Sign in and obtain a Firebase JWT token |
| `GET` | `/api/events` | Authenticated | List active upcoming events ordered by `dateTime` |
| `GET` | `/api/events/search` | Authenticated | Filter by `name`, `venue`, `category`, `startDate`, `endDate`, `timeZone`, `minPrice`, `maxPrice`, `includePast` |
| `GET` | `/api/events/stream` | Authenticated | SSE stream of committed public inventory updates across events |
| `GET` | `/api/events/:id/stream` | Authenticated | SSE stream of committed public updates for a single event |
| `GET` | `/api/events/:id/changes` | Authenticated | Catch-up ordered inventory changes (`?sinceVersion=V`) |
| `GET` | `/api/events/:id` | Authenticated | Get active event details (`version`, `metadataVersion`, `scheduleRevision`, `venueTimeZone`) |
| `POST` | `/api/events` | Admin | Create a new event (enforces unique `eventCode`) |
| `PUT` | `/api/events/:id` | Admin | Update metadata/schedule safely (supports `expectedMetadataVersion`, preserves live `seatsAvailable`) |
| `DELETE` | `/api/events/:id` | Admin | Delete if unbooked; archive (`status: 'archived'`) if bookings exist |
| `POST` | `/api/events/:id/add-seats` | Admin | Add whole-number seats (`{ "seats": 50 }`, optional `requestKey` / `Idempotency-Key`) |
| `POST` | `/api/events/:id/book` | Authenticated | Book tickets atomically (`{ "tickets": 2 }`, optional `requestKey`, `expectedPrice`, `expectedScheduleRevision`) |
| `GET` | `/api/bookings/me` | Authenticated | List own bookings, or recover a specific booking via `?requestKey=...` |
| `POST` | `/api/bookings/:id/cancel` | Authenticated | Cancel own booking before event starts and restore seats atomically |

---

## Local Setup & Running Instructions

### Prerequisites
* **Node.js** v20+ (`v22.19.0` verified) and **npm**
* **Azure Cosmos DB** (Azure Cosmos DB NoSQL account or local emulator in `docker-compose.yml`)
* **Firebase Auth** (Firebase project or **Java 19+** for the local Firebase Auth Emulator in `firebase.json`)

### 1. Backend Configuration (`backend/.env`)

```powershell
cd backend
Copy-Item .env.example .env
```

Set `COSMOS_ENDPOINT`, `COSMOS_KEY`, `COSMOS_DATABASE=stagepass_db`, `FIREBASE_PROJECT_ID=stagepass-local`, `FIREBASE_WEB_API_KEY=local-emulator-api-key`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, and `ADMIN_REGISTRATION_SECRET`.

### 2. Start Firebase Auth Emulator (Local Mode, `D:` Cache Paths)

```powershell
$env:FIREBASE_EMULATORS_PATH="D:\incubyte project\.devcache\firebase-emulators"
$env:XDG_CONFIG_HOME="D:\incubyte project\.devcache\xdg-config"

.\.devcache\tools\node_modules\.bin\firebase.cmd emulators:start --only auth --project stagepass-local --import ".\.devcache\firebase-auth-data" --export-on-exit ".\.devcache\firebase-auth-data"
```

### 3. Install, Seed, Build, and Run the Backend

```powershell
cd backend
npm install
npm run seed    # Creates admin@stagepass.dev, user@stagepass.dev, and 4 sample events
npm run dev     # Starts development server on http://localhost:5000
```

Production build:

```powershell
npm run build
npm start
```

Default seeded accounts (`src/scripts/seed.ts`):
* **Admin:** `admin@stagepass.dev` / `Admin@1234`
* **Attendee:** `user@stagepass.dev` / `User@1234`

### 4. Frontend Setup
*Pending — frontend SPA will be added when requested.*

---

## Testing, Contention Proofs & Benchmark Results

```powershell
cd backend
npm test                                    # Runs 71 unit + integration + concurrency proof tests
npm run test:coverage                       # Generates V8 coverage report
npx tsx src/scripts/benchmarkContention.ts  # Runs live 20x race + 50-for-10 benchmark against running API
```

* **Automated Test Suite:** **7 / 7 test files, 71 / 71 tests passing**, **81.65% overall line coverage** (**97.21%** across `src/application/`), clean `tsc` build.
* **Live Azure Cosmos DB Benchmark (`stagepass-cosmos-2612`, Central India, `400 RU/s` shared):**
  * **20 x 1-seat contention races:** **20 wins, 20 conflicts, 0 errors**; conflict latency `p50 = 207.44 ms`, `p95 = 345.08 ms` (`5/20` missed `250 ms` over home-broadband-to-Central-India RTT); SSE broadcast `p50 = 51.69 ms`, `p95 = 112.38 ms` (`0/20` missed `500 ms`).
  * **50 concurrent 1-ticket requests for 10 tickets:** **10 confirmations (`201`), 40 sold-out conflicts (`409`), 0 errors, `0` seats remaining** (`p50 = 1650.27 ms`, `p95 = 2126.19 ms`).
* Full report: **[`docs/test-report/backend-test-report.md`](docs/test-report/backend-test-report.md)**.

---

## Screenshots
*Screenshots will be added once the React + Tailwind frontend UI is implemented.*

---

## My AI Usage

### AI Tools Used
* **Google Antigravity (Gemini)** — Used inside the desktop/IDE workflow for architecture planning, TDD implementation, concurrency/outbox hardening, and live Azure Cosmos DB verification.

### How I Used AI
* **Architecture & Concurrency Design:** Designed the layered SOLID ports, Azure Cosmos DB single-partition `events_bookings` schema (`EVENT`, `BOOKING`, `BOOKING_INTENT`, `SEAT_ADD_INTENT`, `INVENTORY_EVENT`), optimistic ETag retry logic, and SSE/outbox catch-up model.
* **TDD (`Red-Green-Refactor`) Implementation:** Authored failing unit, API integration, and barrier contention tests (`[RED]`) before implementing service rules, Cosmos DB batch repositories, SSE routes, and timezone-aware search (`[GREEN]`), followed by helper extraction (`[REFACTOR]`).
* **Live Cloud Provisioning & Benchmarking:** Configured the Free Tier Azure Cosmos DB account (`stagepass-cosmos-2612`) and local Firebase Auth Emulator strictly on `D:` drive, ran live end-to-end API/database checks, and executed the reproducible contention and latency benchmark script.

### Reflection on AI Impact
* Using AI accelerated TDD test design around subtle real-world edge cases (e.g., ensuring two 1-ticket buyers both succeed when 2 seats remain instead of failing on the first 412 collision, preserving live seat inventory during concurrent admin metadata edits, scoping idempotency intents per user, and keeping public SSE payloads free of PII), while allowing every claim to be verified directly by automated tests and live Cosmos DB benchmarks.
