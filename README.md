# Gatherly - Event Ticket Booking System

Gatherly is a full-stack event-ticket booking application built for the Incubyte TDD kata. It supports secure user accounts, role-based event administration, searching, ticket booking, and cancellation.

## Tech stack

- React, TypeScript, Vite, Tailwind CSS
- Node.js, Express, TypeScript
- SQLite (`node:sqlite`), JWT, bcrypt
- Vitest integration tests

## Features

- Register and log in with password hashing and JWT authentication.
- Admin-only event creation, update, deletion, and seat additions through the protected API.
- Upcoming event discovery and search by name, venue, category, date range, and price range.
- Ticket booking validates whole positive quantities, available capacity, and future event dates.
- Every booking stores price-at-booking, status, timestamps, user, and event.
- Users can view and cancel only their own future, confirmed bookings; cancelled seats return to availability.

## Run locally

Requirements: Node.js 22+ (Node.js 24 is recommended because the app uses the built-in `node:sqlite` module).

```bash
npm install
Copy-Item .env.example .env
npm run seed
```

In separate terminals, run:

```bash
npm run dev:server
npm run dev
```

Open the URL shown by Vite (normally `http://localhost:5173`). The seeded administrator account is `admin@gatherly.local` with password `AdminPass123!`. Change this credential for any non-demo environment.

## Tests and quality checks

```bash
npm test
npm run typecheck
npm run build
```

The API test suite verifies registration/login, role enforcement, duplicate event-code rejection, booking capacity protection, and cancellation seat restoration.

## API overview

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login` |
| Events | `GET /api/events`, `GET /api/events/search`, `POST/PUT/DELETE /api/events/:id` |
| Booking | `POST /api/events/:id/book`, `POST /api/events/:id/add-seats`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` |

All event and booking routes require `Authorization: Bearer <JWT>`. Mutation endpoints marked admin-only require an account whose role is `ADMIN`.

## My AI Usage

I used Codex as a collaborative development assistant to scaffold the TypeScript/React application, draft test cases, explain implementation choices, and help verify the build. I reviewed the generated code, tested the business rules, and made the implementation decisions. The full, unedited AI conversation export is maintained in the repository's `prompts/` directory before submission, as required by the assessment.

## Submission checklist

- [ ] Add complete, unedited AI chat-history exports to `prompts/`.
- [ ] Add application screenshots to this README.
- [ ] Run the test, typecheck, and build commands.
- [ ] Commit all work with the required AI co-author trailers.
- [ ] Submit the repository link or generate and verify a Git bundle.
