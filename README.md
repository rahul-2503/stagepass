# StagePass — Event Ticket Booking System

StagePass is a full-stack Event Ticket Booking System built for the **TDD Kata: Event Ticket Booking System**. It follows **Test-Driven Development (Red-Green-Refactor)**, **SOLID** architecture, and clean separation between domain logic, application services, persistence adapters, and HTTP transport.

> **Current Workspace Status:** The **Backend REST API**, **Azure Cosmos DB + Firebase Auth integration**, and **automated test suite (`53/53` passing)** are complete and verified live. The **React + Tailwind frontend SPA** and application **screenshots** will be added in the next phase.

---

## Architecture & Tech Stack

### Backend (`backend/`)
* **Runtime & Framework:** Node.js, TypeScript, Express, Zod
* **Database:** Azure Cosmos DB (NoSQL API via `@azure/cosmos`)
  * `users` container (partition key `/id`)
  * `events_bookings` container (partition key `/eventId`) storing `EVENT` and `BOOKING` documents in the same logical partition so ticket booking & cancellation execute atomically via **Cosmos DB `TransactionalBatch`** + **ETag (`IfMatch`)** optimistic concurrency
  * `event_codes` container (partition key `/id`) enforcing global case-insensitive `eventCode` uniqueness
* **Authentication & RBAC:** Firebase Authentication (`firebase-admin` + Identity Toolkit REST API) issuing JWT ID tokens with custom `role` claims (`user` | `admin`), supporting both cloud Firebase projects and the local **Firebase Auth Emulator**
* **Testing:** Vitest, Supertest, V8 Coverage

### Layered Structure (`backend/src/`)
```text
backend/src/
├── domain/          # Pure entities (User, Event, Booking), typed DomainErrors, port interfaces
├── application/     # AuthService, EventService, BookingService & validation helpers
├── infrastructure/  # Cosmos DB repositories, FirebaseAuthAdapter, SystemClock
├── presentation/    # Express routes, controllers, JWT/RBAC middleware, Zod schemas, errorHandler
├── config/          # Environment loader (env.ts)
├── scripts/         # Database & sample event seeder (seed.ts)
├── container.ts     # Dependency injection composition root
├── app.ts           # Express app factory
└── server.ts        # HTTP entrypoint
```

---

## REST API Reference

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check (`{ status: "ok" }`) |
| `POST` | `/api/auth/register` | Public | Register a user (`adminSecret` grants `admin` role) |
| `POST` | `/api/auth/login` | Public | Sign in and obtain a Firebase JWT token |
| `GET` | `/api/events` | Authenticated | List all upcoming events ordered by `dateTime` |
| `GET` | `/api/events/search` | Authenticated | Filter by `name`, `venue`, `category`, `startDate`, `endDate`, `minPrice`, `maxPrice`, `includePast` |
| `GET` | `/api/events/:id` | Authenticated | Get single event details |
| `POST` | `/api/events` | Admin | Create a new event (enforces unique `eventCode`) |
| `PUT` | `/api/events/:id` | Admin | Update event details (validates `eventCode` uniqueness) |
| `DELETE` | `/api/events/:id` | Admin | Delete an event and release its `eventCode` |
| `POST` | `/api/events/:id/add-seats` | Admin | Add whole-number seats (`{ "seats": 50 }`) |
| `POST` | `/api/events/:id/book` | Authenticated | Book whole-number tickets (`{ "tickets": 2 }`) atomically |
| `GET` | `/api/bookings/me` | Authenticated | View the logged-in user's bookings |
| `POST` | `/api/bookings/:id/cancel` | Authenticated | Cancel own booking before event starts and restore seats |

---

## Local Setup & Running Instructions

### Prerequisites
* **Node.js** v20+ and **npm**
* **Azure Cosmos DB** (either an Azure Cosmos DB NoSQL account or the local emulator in `docker-compose.yml`)
* **Firebase Auth** (either a Firebase project or **Java 19+** to run the local Firebase Auth Emulator configured in `firebase.json`)

### 1. Backend Configuration (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and fill in your Azure Cosmos DB and Firebase values:

```powershell
cd backend
Copy-Item .env.example .env
```

Key environment variables in `backend/.env`:
* `PORT=5000`
* `CORS_ORIGIN=http://localhost:5173`
* `COSMOS_ENDPOINT` & `COSMOS_KEY` — Your Azure Cosmos DB NoSQL endpoint and primary key (or `https://localhost:8081` + `COSMOS_ALLOW_SELF_SIGNED=true` for local emulator)
* `COSMOS_DATABASE=stagepass_db`
* `FIREBASE_PROJECT_ID=stagepass-local`
* `FIREBASE_WEB_API_KEY` — Any non-empty placeholder for the emulator (e.g. `local-emulator-api-key`), or your Firebase Web API key in cloud mode
* `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` — Leave uncommented when running the local Auth Emulator; comment out and configure `GOOGLE_APPLICATION_CREDENTIALS` or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` for cloud Firebase
* `ADMIN_REGISTRATION_SECRET` — Secret required when registering an admin via `POST /api/auth/register`

### 2. Start Firebase Auth Emulator (Local Mode)

From the project root (using `firebase.json` on port `9099`):

```powershell
# Optional: keep emulator caches & auth snapshots on D: drive
$env:FIREBASE_EMULATORS_PATH="D:\incubyte project\.devcache\firebase-emulators"
$env:XDG_CONFIG_HOME="D:\incubyte project\.devcache\xdg-config"

npx firebase-tools emulators:start --only auth --project stagepass-local --import ".\.devcache\firebase-auth-data" --export-on-exit ".\.devcache\firebase-auth-data"
```

### 3. Install, Seed, Build, and Run the Backend

```powershell
cd backend
npm install
npm run seed    # Creates containers (if needed), admin@stagepass.dev, user@stagepass.dev, and 4 sample events
npm run dev     # Starts development server on http://localhost:5000
```

For production builds:

```powershell
npm run build
npm start
```

Default seeded accounts created by `src/scripts/seed.ts` (configurable via `SEED_ADMIN_*` / `SEED_USER_*` env vars):
* **Admin:** `admin@stagepass.dev` / `Admin@1234`
* **Attendee:** `user@stagepass.dev` / `User@1234`

### 4. Frontend Setup
*Pending — the React + Tailwind CSS single-page application will be added under `frontend/`.*

---

## Testing & Test Report

Run the backend unit and Supertest integration tests from `backend/`:

```powershell
cd backend
npm test              # Runs all 53 tests
npm run test:coverage # Generates V8 coverage report
```

* Latest backend test & coverage summary: **[`docs/test-report/backend-test-report.md`](docs/test-report/backend-test-report.md)** (**6 / 6 files, 53 / 53 tests passing**, **80.59% overall line coverage**, **99.69% application layer coverage**).

---

## Screenshots
*Screenshots will be added once the React + Tailwind frontend UI is implemented.*

---

## My AI Usage

### AI Tools Used
* **Google Antigravity (Gemini)** — Used inside the IDE/desktop agent workflow for architecture planning, TDD implementation, repository/infrastructure wiring, and live Azure provisioning.

### How I Used AI
* **Architecture & Data Modeling:** Designed the layered domain ports (`IUserRepository`, `IEventRepository`, `IBookingRepository`, `IAuthGateway`) and Azure Cosmos DB single-partition `events_bookings` layout so seat updates and booking state changes run atomically via `TransactionalBatch` with ETag concurrency.
* **TDD (`Red-Green-Refactor`) Workflow:** Authored failing unit and Supertest integration tests first (`[RED]`), implemented service and API logic to pass them (`[GREEN]`), and extracted shared helpers in `src/application/validation.ts` and `BookingService` (`[REFACTOR]`), including the inclusive date-only `endDate` search fix.
* **Infrastructure & Live Cloud Verification:** Generated the Cosmos DB repositories, `FirebaseAuthAdapter`, Zod validation schemas, seed script, and automated Azure CLI + Firebase Auth Emulator setup kept strictly on `D:` drive, followed by live API and Cosmos DB Data Explorer verification.

### Reflection on AI Impact
* Using AI accelerated boilerplate, TypeScript port definitions, and exhaustive edge-case test generation (e.g., ETag 412 conflicts, compensating rollbacks on Firebase/Cosmos partial failures, and date-boundary normalization), while enforcing strict TDD commit discipline and leaving clean extension points for the upcoming React frontend.
