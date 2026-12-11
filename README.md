# Gatherly - Event Ticket Booking System

Gatherly is a full-stack event-ticket booking application built for the Incubyte TDD kata. It supports account registration, role-based event administration, discovery and filtering, booking, and cancellation.

## Tech stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Node.js, Express, TypeScript, Zod
- Database: SQLite through Node's built-in `node:sqlite`
- Security: bcrypt password hashing, JWT, HttpOnly session cookie, CORS allowlist, authentication rate limiting
- Testing: Vitest integration tests

## Features

- Register and log in securely.
- Browse upcoming events and filter by name, venue, category, and price.
- Book a positive whole number of tickets only while capacity remains and the event has not started.
- See and cancel your own eligible bookings; cancelled seats return to availability.
- Administrator-only create, update, delete, and add-seat event controls.
- Immutable booking total calculated from the event ticket price at booking time.

## Run locally

Requirements: Node.js 22 or later.

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before continuing. Set a long, unique `JWT_SECRET` plus local-only `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` values. Then seed the database and start the backend:

```powershell
npm run seed
npm run dev:server
```

In another terminal, start the frontend:

```powershell
npm run dev
```

Open the Vite URL shown in the terminal, normally `http://localhost:5173`.

## Verification

```powershell
npm test
npm run typecheck
npm run build
```

The test suite covers authentication, authorization, duplicate event codes, event administration, search, booking capacity, ticket validation, price calculation, booking ownership, booking visibility, cancellation, and seat restoration. See [the test report](docs/test-report.md) for the latest recorded results.

## API overview

| Area | Endpoints |
| --- | --- |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` |
| Events | `GET /api/events`, `GET /api/events/search`, `POST/PUT/DELETE /api/events/:id`, `POST /api/events/:id/add-seats` |
| Bookings | `POST /api/events/:id/book`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` |

Protected routes accept the HttpOnly session cookie used by the frontend. API clients may send `Authorization: Bearer <JWT>`.

## Screenshots

Add final application screenshots to `docs/screenshots/` before submission and embed them here. Recommended coverage: the event dashboard, a successful booking, My Bookings, and the administrator event-management view.

## My AI Usage

I used Codex as a collaborative development assistant to plan the architecture, scaffold the TypeScript/React/Express application, draft and extend tests, investigate build issues, and review implementation risks. I reviewed the generated changes, ran the verification commands, and made the final implementation decisions.

The complete, unedited AI conversation exports for this assessment must be added under `prompts/` before submission. They are intentionally not summarised or edited.

## Submission checklist

- [ ] Add complete, unedited AI chat-history exports under `prompts/`.
- [ ] Add and embed final application screenshots.
- [x] Run tests, type-checking, and production build.
- [ ] Confirm every AI-assisted commit has the required co-author trailer.
- [ ] Push the final commit and submit the public repository link or a verified Git bundle.
