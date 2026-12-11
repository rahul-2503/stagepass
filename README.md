# StagePass

**Live App on Azure:** https://stagepass-live.azurewebsites.net *(deployed in `Central India` right alongside Azure Cosmos DB `stagepass-cosmos-2612`, using `CloudJwtAuthAdapter` in production & Firebase Auth Emulator locally — note: Azure Static Web Apps regions weren't permitted by the student subscription region policy, so Azure App Service Linux hosts both the built React SPA and Node API together cleanly on one origin).*

### Why I Built It This Way

If you have ever tried buying tickets for a big concert or an India match the second sales open, you already know the exact headache I wanted to solve here.

It usually goes like this: two friends are staring at the same screen, it says **1 ticket left**, both of them hit Confirm at almost the exact same moment, the spinner hangs for four seconds, someone's Wi-Fi blips halfway through UPI approval — and either two people walk away thinking they got the last seat, one person gets charged with no ticket, or nobody cancels cleanly without leaving the inventory stuck.

When I started **StagePass**, it would have been easy to stick four dummy arrays in SQLite, put a "Book" button on a generic card, and call it a day. Instead, I wanted the app to behave like an actual live box office where two open browsers can race for the exact same seat over real cloud storage and come out with the right answer every single time — and look like something a real person would enjoy booking on rather than another neon AI template.

---

## What Happens Under the Hood (Without the Jargon)

I split the app into two halves inside this repo:

* **`backend/` (Node.js + TypeScript + Express + Azure Cosmos DB + Firebase Auth):**
  Every event, booking receipt, idempotency key, payment hold, and live change item for a given show shares the **same Azure Cosmos DB partition (`/eventId`)**. That sounds technical, but the reason is simple: when someone buys tickets, we can use a `TransactionalBatch` with an ETag check (`IfMatch`) so deducting seats, saving the booking, storing their retry key, and recording the live update either **all happen together or none of them happen at all**. If two people grab two single tickets when two seats are left, optimistic retries let both succeed. If they fight over the last single ticket, one gets confirmed and the other immediately gets a clear `409` saying *"This event has sold out."*

* **`frontend/` (React + Vite + Tailwind CSS):**
  Instead of forcing users to hit Refresh to see if a show sold out, the dashboard opens a Server-Sent Events stream (`/api/events/stream`) using a subscribe-and-buffer pattern (`useLiveEvents.js` + `liveSync.js`). Every seat change in Cosmos DB broadcasts across other open tabs automatically, and if messages arrive out of order after a tab wakes up, the browser catches up from `/api/events/:id/changes` cleanly. Visually, I iterated through three designs before landing on the current editorial look — warm alabaster background, obsidian blocks, serif typography (`Cormorant Garamond` + `Plus Jakarta Sans`), and custom stage photography in `frontend/public/images/`.

* **Real Events & Hosted UPI/Card Sandbox Checkout:**
  Early on I got tired of looking at fake seeded strings like *"India Cloud Summit"*, so I wired `RealEventFeedImporter.ts` to pull real upcoming tech conferences from **Confs.tech** (`conference-data` GitHub JSON), live fixtures from **ESPN's public JSON scoreboards**, and real Dec 2026–Jan 2027 Indian concerts, theatre shows, and expos (*Techfest IIT Bombay*, *NMACC*, *NCPA*, *Lollapalooza India*, *Foo Fighters*, *Gorillaz*). When a buyer clicks **Proceed to Pay**, the server locks a **5-minute durable `HOLD` document** in Cosmos DB and redirects the browser to `/pay/:holdId` (**StagePass Pay**), where you can test UPI/QR, Credit/Debit Card, NetBanking, simulated bank declines, or cancelling to release seats back live across open browsers.

---

## What Is Built vs. Design-Only

Because a real ticketing engine touches a lot of edge cases, here is an honest split of what actually runs in code today versus what I left architectural notes for:

### Built & Working End-to-End (Quantity-Based Events)
* **All 11 core API endpoints** required by the assessment (`register`, `login`, event CRUD & search, `book` with `{"tickets": 2}`, `add-seats` with `{"seats": 50}`, `bookings/me`, and `cancel`), plus `/api/health`.
* **Optimistic concurrency & retry safety:** `requestKey` / `Idempotency-Key` stored right inside the booking transaction so double-taps or Wi-Fi drops return the exact original receipt without double-charging.
* **Price, schedule & time-zone guards:** Shows display their `venueTimeZone`, date filters respect midnight boundaries in the venue's zone, admin edits use `metadataVersion` so saving a title edit never stomps over concurrent ticket sales, and cancelling an already-booked show archives it (`status: 'archived'`) instead of breaking historical receipts.
* **Live feed sync + 5-minute payment holds (`/pay/:holdId`):** Locking seats during checkout, recovering expired holds without wiping a newer buyer's hold (`IfMatch` on both `hold` and `event`), deduplicating settled payments on `gatewayEventId`, and recording a `REFUND_OBLIGATION` if a payment comes in late after expiry. *(The payment gateway UI & `/api/payments/gateway/complete` act as an intentional sandbox processor; everything in Cosmos DB around holds and refunds is real.)*

### Design-Only Notes (Not Implemented in Code)
* **Numbered Seat Maps (`F8`, `F7–F9`):** Would extend the `/eventId` partition with individual `SEAT_ALLOC` documents locked in consistent sorted order inside a `TransactionalBatch`.
* **Async Email Delivery, Physical Counter Sync, Surge Queue & Gate QR Scanning:** Confirmation would commit before queuing a `DELIVERY_JOB`; box-office counters would share the same Cosmos DB batch authority; admissions would flip `issued` → `redeemed` atomically at venue scanners.

---

## REST Endpoints Quick Reference

| Method | Endpoint | Access | What it does |
|---|---|---|---|
| `GET` | `/api/health` | Public | Basic liveness check (`{ status: "ok" }`) |
| `POST` | `/api/auth/register` | Public | Create user account (optional `adminSecret` creates an admin) |
| `POST` | `/api/auth/login` | Public | Sign in and get Firebase JWT |
| `GET` | `/api/events` | Signed in | Upcoming active shows sorted by start time |
| `GET` | `/api/events/search` | Signed in | Filter by `name`, `venue`, `category`, dates (`timeZone`), price bounds |
| `GET` | `/api/events/stream` | Signed in | Live SSE updates for active shows (public fields only, zero PII) |
| `GET` | `/api/events/:id/stream` | Signed in | Live SSE updates scoped to one event |
| `GET` | `/api/events/:id/changes` | Signed in | Missed version catch-up (`?sinceVersion=V`) |
| `GET` | `/api/events/:id` | Signed in | Single active show details + current `version` / `scheduleRevision` |
| `POST` | `/api/events/sync-live` | Admin | Pull live upcoming conferences (Confs.tech), ESPN sports & seasonal shows |
| `POST` | `/api/events` | Admin | Publish a new show (rejects duplicate `eventCode`) |
| `PUT` | `/api/events/:id` | Admin | Update metadata/schedule (checks `expectedMetadataVersion`, keeps live seats) |
| `DELETE` | `/api/events/:id` | Admin | Deletes unbooked shows; archives (`archived`) if tickets were sold |
| `POST` | `/api/events/:id/add-seats` | Admin | Add whole-number seats (`{ "seats": 50 }`, optional `requestKey`) |
| `POST` | `/api/events/:id/holds` | Signed in | Reserve a 5-min hold (`redirectPath: "/pay/:holdId"`) atomically |
| `GET` | `/api/holds/:id` | Signed in | Read owner checkout hold & countdown |
| `POST` | `/api/holds/:id/release` | Signed in | Release an active hold back into live inventory |
| `POST` | `/api/payments/gateway/complete` | Signed in | Settle sandbox Card / UPI / NetBanking outcome cleanly |
| `POST` | `/api/events/:id/book` | Signed in | Direct atomic booking (`{ "tickets": 2 }`, idempotent with `requestKey`) |
| `GET` | `/api/bookings/me` | Signed in | Your bookings ledger (or `?requestKey=...` recovery after network drop) |
| `POST` | `/api/bookings/:id/cancel` | Signed in | Owner cancels before show start; returns seats atomically |

---

## Running It Locally

### What You Need
* **Node.js** `v20+` (built on `v22.19.0`) & **npm**
* **Azure Cosmos DB** (cloud NoSQL account or the Cosmos Emulator in `docker-compose.yml`)
* **Firebase Auth** (or Java 19+ for the local Firebase Auth Emulator in `firebase.json`)

### 1. Configure `backend/.env`

```powershell
cd backend
Copy-Item .env.example .env
```

Fill in `COSMOS_ENDPOINT`, `COSMOS_KEY`, `COSMOS_DATABASE=stagepass_db`, `FIREBASE_PROJECT_ID=stagepass-local`, `FIREBASE_WEB_API_KEY=local-emulator-api-key`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, and `ADMIN_REGISTRATION_SECRET`.

### 2. Start the Local Firebase Auth Emulator (Optional for Local Dev)

```powershell
$env:FIREBASE_EMULATORS_PATH="$PWD\.devcache\firebase-emulators"
$env:XDG_CONFIG_HOME="$PWD\.devcache\xdg-config"

.\.devcache\tools\node_modules\.bin\firebase.cmd emulators:start --only auth --project stagepass-local --import ".\.devcache\firebase-auth-data" --export-on-exit ".\.devcache\firebase-auth-data"
```

### 3. Install, Seed Real Events, and Start the API (`http://localhost:5000`)

```powershell
cd backend
npm install
npm run seed    # Creates admin@stagepass.dev / user@stagepass.dev + imports live events
npm run dev
```

Seeded login accounts (`src/scripts/seed.ts`):
* **Admin:** `admin@stagepass.dev` / `Admin@1234`
* **Attendee:** `user@stagepass.dev` / `User@1234`

### 4. Start the React App (`http://localhost:5173`)

```powershell
cd frontend
npm install
npm run dev     # Proxies /api calls cleanly to localhost:5000
```

Production build:

```powershell
npm run build
```

---

## Tests, Benchmarks & What the Numbers Actually Showed

```powershell
# Backend automated suite (76 passing) & live Cosmos DB load script
cd backend
npm test
npm run test:coverage
npx tsx src/scripts/benchmarkContention.ts

# Frontend tests (10 passing) & 3-browser Chromium live E2E proof
cd ../frontend
npm test
npm run test:coverage
node tests/e2e/threeBrowserProof.mjs
```

* **Backend (`11 / 11` files, `76 / 76` tests passing):** `tsc --noEmit` exits cleanly with zero errors (`npm run test:coverage` report in [`backend-test-report.md`](docs/test-report/backend-test-report.md)).
* **Frontend (`2 / 2` files, `10 / 10` tests passing):** `79.22%` overall line coverage (`85.35%` across `src/components/`), covering live SSE reconciliation, out-of-order replay, Wi-Fi recovery, `PRICE_CHANGED` prompts, admin metadata conflict reloads, and the `/pay/:holdId` Card/UPI gateway redirect.
* **3-Browser Live Chrome Proof (`threeBrowserProof.mjs`):** Spins up three real headless Chrome sessions (*Rahul*, *Meera* with her SSE stream stalled so her modal stays stale, and a passive *Viewer*) against live Azure Cosmos DB. Rahul locks the last ticket and redirects to `/pay/:holdId`, the passive Viewer flips to `Sold Out` automatically without refreshing (`805 ms`), Meera's stale click gets hit with `409` `"This event has sold out."` (`377 ms`), Rahul finishes UPI payment and cancels from *My Bookings*, and Viewer's count restores back to `1`.
* **Live Azure Cosmos DB Contention Run (`Central India`, `400 RU/s` shared Free Tier):**
  * **20 concurrent 1-seat races:** `20` confirmations (`201`), `20` conflicts (`409`), `0` errors. Conflict latency was `p50 = 207.44 ms`, `p95 = 345.08 ms` (`5/20` crossed the 250 ms target because requests hop over broadband to Azure Central India plus an ETag retry read); live SSE push was `p50 = 51.69 ms`, `p95 = 112.38 ms` (`0/20` missed 500 ms).
  * **50 concurrent 1-ticket requests for 10 tickets:** Exactly `10` booked (`201`), `40` sold-out conflicts (`409`), `0` errors, `0` seats left (`p50 = 1650.27 ms`, `p95 = 2126.19 ms`).

Full test breakdowns live in [`docs/test-report/full-test-report.md`](docs/test-report/full-test-report.md) and [`docs/test-report/backend-test-report.md`](docs/test-report/backend-test-report.md).

---

## Screenshots

### Sign In & Box Office Entrance
![StagePass Login](docs/screenshots/01-login.png)

### Live Upcoming Shows & Spotlight Carousel
![Upcoming Events Dashboard](docs/screenshots/02-dashboard.png)

### Passive Browser Updating Live Without Refreshing
![Passive Viewer Live Sold Out](docs/screenshots/03-passive-live-update.png)

### Stale Tab Conflict Recovery
![Stale Screen Conflict Modal](docs/screenshots/04-stale-conflict.png)

### StagePass Pay — Hosted UPI / Card Checkout Redirect (`/pay/:holdId`)
![StagePass Pay UPI & Card Gateway](docs/screenshots/07-payment-gateway.png)

### My Bookings Ledger & Cancellation
![My Bookings Receipts](docs/screenshots/05-my-bookings.png)

### Organizer Admin Studio & Live Feed Sync
![Admin Organizer Studio](docs/screenshots/06-admin-studio.png)

---

## My AI Usage

### AI Tools Used
* **Google Antigravity (Gemini):** Used directly inside the workspace to bounce architecture ideas around, follow Red-Green-Refactor TDD steps, build and debug the React UI and backend TypeScript modules, generate the five stage photographs in `frontend/public/images/`, and automate the 3-browser E2E test harness. (Full redacted raw chat transcripts are preserved in [`prompts/`](prompts/).)

### How I Used AI
* **Database & concurrency architecture:** I wanted a real cloud database rather than mocks, and the assistant helped map out placing events, bookings, idempotency intents, holds, and outbox items inside the same Azure Cosmos DB `/eventId` partition so `TransactionalBatch` + `IfMatch` ETags handle races cleanly without distributed locks.
* **Strict TDD loop & subtle bugs:** Almost every feature started with a failing Vitest test (`[RED]`) before implementation (`[GREEN]`) and cleanup (`[REFACTOR]`). For instance, we caught that two single-ticket buyers racing on 2 seats could accidentally reject the loser on the first ETag `412` unless retries re-checked remaining inventory, and that a date-only filter (`endDate=2026-12-25`) was matching midnight start instead of end of day in the venue timezone.
* **Finding a real UI aesthetic & real data:** The first version looked too plain, and the second looked flashy and "AI-generated" with cartoon vector doodles, so I pushed the assistant to throw those out, generate bespoke architectural stage photography, and move to a minimal editorial layout with real upcoming conferences/sports from `confs.tech` and `espn.com` plus a proper Card/UPI mock gateway flow.

### Reflection on AI Impact
Working with an AI coding partner compressed days of TypeScript boilerplate, Zod validation wiring, Supertest setup, and React component scaffolding down to hours — which freed me up to care about things I'd normally run out of time for, like live SSE buffer synchronization, ETag race proofs across multiple Chrome windows, and visual polish. At the same time, it wasn't autopilot: I still had to call out when Tailwind opacity classes or portrait image heights broke above-the-fold framing in screenshots, keep real databases separate from `C:` drive storage limits, verify every number against actual test runs, and keep strict TDD boundaries in Git history.
