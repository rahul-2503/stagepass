# StagePass — Event Ticket Booking System

StagePass is a full-stack Event Ticket Booking System built for the **TDD Kata: Event Ticket Booking System** and hardened for real-world concurrent ticket sales, failure recovery, and live multi-browser availability synchronization. It follows **Test-Driven Development (Red-Green-Refactor)**, **SOLID** architecture, and clean separation between domain logic, application services, persistence adapters, and React UI.

---

## Architecture & Tech Stack

### Backend (`backend/`)
* **Runtime & Framework:** Node.js (`v22.19.0`), TypeScript, Express, Zod
* **Database:** Azure Cosmos DB (NoSQL API via `@azure/cosmos`)
  * `users` container (partition key `/id`)
  * `events_bookings` container (partition key `/eventId`) storing `EVENT`, `BOOKING`, `BOOKING_INTENT`, `SEAT_ADD_INTENT`, and `INVENTORY_EVENT` (transactional outbox) documents in the same logical partition so inventory updates, receipts, idempotency keys, and outbox events commit **atomically via Cosmos DB `TransactionalBatch` + ETag (`IfMatch`)**
  * `event_codes` container (partition key `/id`) enforcing global case-insensitive `eventCode` uniqueness across concurrent admins
* **Live Availability:** Server-Sent Events (`GET /api/events/stream`, `GET /api/events/:id/stream`) + ordered catch-up (`GET /api/events/:id/changes?sinceVersion=V`) backed by `LiveAvailabilityHub` and `OutboxDispatcher` (public-only payload; zero PII)
* **Authentication & RBAC:** Firebase Authentication (`firebase-admin` + Identity Toolkit REST API) issuing JWT ID tokens with custom `role` claims (`user` | `admin`), supporting both cloud Firebase projects and the local **Firebase Auth Emulator**
* **Testing:** Vitest, Supertest, V8 Coverage

### Frontend (`frontend/`)
* **Stack:** HTML5, CSS3, Tailwind CSS, React (Vite)
* **Design System:** Haute-couture Parisian editorial aesthetic on a warm alabaster canvas (`#FAF9F6`) with obsidian ink (`#0F0F0F`), brushed champagne-brass accents (`#B89B5E` / `#C5A869`), hairlines (`#E4DFD6`), **Cormorant Garamond** serif display headings paired with **Plus Jakarta Sans** tracked micro-labels, curated architectural stage photography (`public/images/`), interactive obsidian `AtelierHeroShowcase` lookbook carousel, satin-sweep `.btn-atelier` actions, hairline collection chapter tabs (`CategoryStrip`), and a two-column obsidian/alabaster box-office folio (`BookingModal`)
* **Live Client Sync (`src/hooks/useLiveEvents.js` & `src/utils/liveSync.js`):** Subscribes and buffers SSE updates before loading snapshot `V`, applies ordered deltas (`version === V + 1`), ignores duplicates (`version <= V`), recovers gaps/out-of-order versions (`version > V + 1`) via `/changes`, and catches up automatically on reconnect or waking tabs
* **Resilient UX:** Stable `requestKey` per purchase intent, dropped-connection `"Checking your booking"` recovery, `401` expired checkout preservation & account-switch isolation, live price/schedule re-confirmation, and Admin metadata conflict reload
* **Testing:** Vitest, React Testing Library, and 3-browser Chromium Playwright E2E

---

## Implemented vs. Design-Only Capabilities

### Implemented & Proven (Quantity-Based Events)
* **PDF Core Contract Preserved:** All 11 PDF endpoints (`register`, `login`, `GET/POST/PUT/DELETE /api/events`, `/search`, `/book` accepting `{"tickets":2}`, `/add-seats` accepting `{"seats":50}`, `/api/bookings/me`, `/api/bookings/:id/cancel`) + `GET /api/health` and `GET /api/events/:id`.
* **Contention & Inventory Version Safety:** Optimistic ETag `IfMatch` concurrency with `retryOnConcurrency` so two 1-ticket buyers racing on 2 seats **both succeed**, while racing on 1 remaining seat gives **exactly 1 win and 1 `"This event has sold out."`** (`409` with live `details`).
* **Idempotency & Crash Recovery:** `requestKey` / `Idempotency-Key` stored atomically inside the same `TransactionalBatch` (`BOOKING_INTENT` scoped by `userId` for bookings, `SEAT_ADD_INTENT` for `add-seats`), plus `GET /api/bookings/me?requestKey=...` recovery and parameter-mismatch rejection (`409`).
* **Quote, Schedule & Start-Time Guards:** Optional `expectedPrice` & `expectedScheduleRevision` validation, `clock.now()` re-checked after contention wait, `metadataVersion` protection preventing stale admin edits from overwriting live sales, and `scheduleRevision` bump on price/venue/date changes.
* **Archived Shows with Existing Bookings:** Removing an event with existing bookings archives it (`status: 'archived'`), hides it from discovery/sales, releases its `eventCode`, and lets ticket holders cancel before start.
* **Venue Time Zone Search & Display:** `venueTimeZone` on events and timezone-aware `startDate`/`endDate` day boundaries in `GET /api/events/search`.
* **Live Real-Event Ingestion (`RealEventFeedImporter`):** Pulls genuine upcoming tech conferences from **Confs.tech** open JSON (`2027/general.json`, `2027/javascript.json`), live sports fixtures from **ESPN** public JSON feeds, and verified seasonal concerts/theatre calendars into Cosmos DB (accessible via `npm run seed` or Admin `POST /api/events/sync-live`).
* **Checkout Escrow Holds & Hosted Payment Gateway (Scenarios 23–26):** Persists 5-minute `HOLD` documents inside Cosmos DB `/eventId` partitions with atomic `IfMatch` seat locks and SSE broadcasts, redirects buyers to `/pay/:holdId` (`StagePass Pay`) offering **UPI / QR**, **Credit / Debit Card**, and **NetBanking** mock gateway simulation, guards delayed cleanup by `holdId` + ETag, records `REFUND_OBLIGATION` if captured post-expiry, and deduplicates settlements on `gatewayEventId`.
* **Live Availability Outbox & Catch-Up:** Durable `INVENTORY_EVENT` outbox written atomically inside `TransactionalBatch`, SSE streams (`/stream`), and `/changes?sinceVersion=V` recovery.

### Design-Only Examples (Not Built in This Quantity-Based Repo)
The following scenarios from Section 4 / numbered-seat examples in the specification are **architectural design examples only** (the payment gateway above is an intentional client/sandbox payment simulation paired with real durable Cosmos DB hold & refund state, while numbered seat maps and offline venue gate scanning are out of scope):
* **Numbered Seat Maps (`F8`, `F7–F9`):** Would extend `events_bookings` (partition `/eventId`) with durable `SEAT_ALLOC` documents (`id = seat_${showId}_${seatLabel}`) created/replaced in consistent sorted order inside a single `TransactionalBatch` alongside `BOOKING` and `INVENTORY_EVENT`.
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
| `POST` | `/api/events/sync-live` | Admin | Import real upcoming conferences (Confs.tech), sports (ESPN), and verified seasonal schedules |
| `POST` | `/api/events` | Admin | Create a new event (enforces unique `eventCode`) |
| `PUT` | `/api/events/:id` | Admin | Update metadata/schedule safely (supports `expectedMetadataVersion`, preserves live `seatsAvailable`) |
| `DELETE` | `/api/events/:id` | Admin | Delete if unbooked; archive (`status: 'archived'`) if bookings exist |
| `POST` | `/api/events/:id/add-seats` | Admin | Add whole-number seats (`{ "seats": 50 }`, optional `requestKey` / `Idempotency-Key`) |
| `POST` | `/api/events/:id/holds` | Authenticated | Lock 5-minute checkout hold (`redirectPath: "/pay/:holdId"`) and reserve seats atomically |
| `GET` | `/api/holds/:id` | Authenticated | Fetch owner checkout hold status and expiry timer |
| `POST` | `/api/holds/:id/release` | Authenticated | Release an active hold cleanly and restore seats |
| `POST` | `/api/payments/gateway/complete` | Authenticated | Settle Card/UPI/NetBanking payment (`captured`/`failed`), deduplicated per `gatewayEventId` |
| `POST` | `/api/events/:id/book` | Authenticated | Direct express booking (`{ "tickets": 2 }`, optional `requestKey`, `expectedPrice`, `expectedScheduleRevision`) |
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

### 2. Start Firebase Auth Emulator (Local Mode)

```powershell
$env:FIREBASE_EMULATORS_PATH="D:\incubyte project\.devcache\firebase-emulators"
$env:XDG_CONFIG_HOME="D:\incubyte project\.devcache\xdg-config"

.\.devcache\tools\node_modules\.bin\firebase.cmd emulators:start --only auth --project stagepass-local --import ".\.devcache\firebase-auth-data" --export-on-exit ".\.devcache\firebase-auth-data"
```

### 3. Install, Seed, Build, and Run the Backend

```powershell
cd backend
npm install
npm run seed    # Ensures admin@stagepass.dev, user@stagepass.dev, and syncs live conferences & events
npm run dev     # Starts API server on http://localhost:5000
```

Default seeded accounts (`src/scripts/seed.ts`):
* **Admin:** `admin@stagepass.dev` / `Admin@1234`
* **Attendee:** `user@stagepass.dev` / `User@1234`

### 4. Install and Run the Frontend (`frontend/`)

```powershell
cd frontend
npm install
npm run dev     # Starts Vite React SPA on http://localhost:5173 (proxies /api -> localhost:5000)
```

Production frontend build:

```powershell
npm run build
```

---

## Testing, Contention Proofs & Benchmark Results

```powershell
# Backend tests (71 passing) & live Cosmos DB benchmark
cd backend
npm test
npm run test:coverage
npx tsx src/scripts/benchmarkContention.ts

# Frontend unit/component tests (9 passing) & 3-browser live E2E proof
cd ../frontend
npm test
npm run test:coverage
node tests/e2e/threeBrowserProof.mjs
```

* **Backend Automated Suite:** **10 / 10 test files, 75 / 75 tests passing**, **73.49% overall line coverage** (**91.97%** in `src/application/`).
* **Frontend Automated Suite:** **2 / 2 test files, 10 / 10 tests passing**, **79.22% overall line coverage** (**85.35%** in `src/components/`).
* **3-Browser Live Chrome E2E (`threeBrowserProof.mjs`):** Verified Rahul acquiring an escrow hold (`E2E-69841`) and redirecting to `/pay/:holdId`, Passive Viewer redrawing to `Sold Out` automatically via SSE (`805 ms`), Meera's stale tab receiving `409` `"This event has sold out."` (`377 ms` round-trip against live Azure Cosmos DB), and Rahul completing simulated UPI settlement.
* **Live Azure Cosmos DB Benchmark (`stagepass-cosmos-2612`, Central India, `400 RU/s` shared):**
  * **20 x 1-seat contention races:** **20 wins, 20 conflicts, 0 errors**; conflict latency `p50 = 207.44 ms`, `p95 = 345.08 ms` (`5/20` missed `250 ms` over home-broadband-to-Central-India RTT); SSE broadcast `p50 = 51.69 ms`, `p95 = 112.38 ms` (`0/20` missed `500 ms`).
  * **50 concurrent 1-ticket requests for 10 tickets:** **10 confirmations (`201`), 40 sold-out conflicts (`409`), 0 errors, `0` seats left** (`p50 = 1650.27 ms`, `p95 = 2126.19 ms`).
* Full report: **[`docs/test-report/full-test-report.md`](docs/test-report/full-test-report.md)** (and [`docs/test-report/backend-test-report.md`](docs/test-report/backend-test-report.md)).

---

## Screenshots

### Sign In & Editorial Onboarding
![StagePass Login](docs/screenshots/01-login.png)

### Upcoming Events Dashboard & Category Strip
![Upcoming Events Dashboard](docs/screenshots/02-dashboard.png)

### Live Passive Browser Update (No Refresh)
![Passive Viewer Live Sold Out](docs/screenshots/03-passive-live-update.png)

### Stale Screen Conflict Resolution
![Stale Screen Conflict Modal](docs/screenshots/04-stale-conflict.png)

### Mock Payment Gateway (UPI / Card / Hold Timer)
![StagePass Pay UPI & Card Gateway](docs/screenshots/07-payment-gateway.png)

### My Bookings Receipts & Cancellation
![My Bookings Receipts](docs/screenshots/05-my-bookings.png)

### Admin Organizer Studio
![Admin Organizer Studio](docs/screenshots/06-admin-studio.png)

---

## My AI Usage

### AI Tools Used
* **Google Antigravity (Gemini)** — Used inside the desktop/IDE workflow for architecture planning, TDD implementation, concurrency/outbox hardening, React/Tailwind UI construction, and live Azure Cosmos DB + 3-browser E2E verification.

### How I Used AI
* **Architecture & Concurrency Design:** Designed the layered SOLID ports, Azure Cosmos DB single-partition `events_bookings` schema (`EVENT`, `BOOKING`, `BOOKING_INTENT`, `SEAT_ADD_INTENT`, `INVENTORY_EVENT`), optimistic ETag retry logic, and SSE/outbox catch-up model.
* **TDD (`Red-Green-Refactor`) Implementation:** Authored failing unit, Supertest integration, barrier contention, and frontend `liveSync` tests (`[RED]`) before implementing service rules, Cosmos DB batch repositories, SSE routes, timezone-aware search, and React components (`[GREEN]`), followed by helper extraction (`[REFACTOR]`).
* **Frontend Craft & Live Proofs:** Designed an editorial haute-couture lookbook UI anchored by bespoke architectural stage photography (`public/images/`), an interactive `AtelierHeroShowcase` carousel, satin-sweep CTAs, sharp box-office checkout folios, `useLiveEvents` subscribe-and-buffer stream reconciliation, live Azure Cosmos DB benchmarks, and the 3-browser Chrome E2E verification script.

### Reflection on AI Impact
* Using AI accelerated TDD test design and full-stack implementation across subtle real-world edge cases (e.g., ensuring two 1-ticket buyers both succeed when 2 seats remain instead of failing on the first 412 collision, preserving live seat inventory during concurrent admin metadata edits, scoping idempotency intents per user, keeping public SSE payloads free of PII, and handling stale-browser conflicts cleanly), while keeping every claim verified by automated tests and live benchmarks.
