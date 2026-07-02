# Strathmore University Event Management System — Backend (MySQL)

Production-ready Node.js/Express backend using **raw SQL via `mysql2`** — no ORM —
to stay true to the project proposal's RDBMS/MySQL/ACID-compliance language.

## Stack
- Node.js (ES Modules) + Express
- MySQL 8.0+ (`mysql2/promise`, connection pooling, native transactions)
- JWT (stateless auth) + bcryptjs (password hashing)

## File structure

```
.
├── server.js                      # Entry point: verifies DB connection, starts listener
├── app.js                         # Express app: middleware + route mounting
├── package.json
├── .env.example
└── src/
    ├── db/
    │   ├── schema.sql              # Full relational schema — mirrors the Chapter 4 ERD
    │   └── init.js                 # Runs schema.sql + seeds a sample venue (npm run db:init)
    ├── config/
    │   └── db.js                   # mysql2 connection pool + verifyConnection()
    ├── models/
    │   ├── userModel.js             # Plain SQL functions: findUserByEmail, createUser, etc.
    │   ├── venueModel.js
    │   └── eventModel.js            # CRUD + the atomic RSVP/waitlist algorithm (the core of this system)
    ├── middleware/
    │   ├── authMiddleware.js
    │   ├── roleMiddleware.js
    │   └── errorMiddleware.js       # Translates MySQL error codes (ER_DUP_ENTRY, FK violations, etc.)
    ├── controllers/
    │   ├── authController.js
    │   ├── eventController.js
    │   └── venueController.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── eventRoutes.js
    │   └── venueRoutes.js
    └── utils/
        ├── AppError.js
        ├── catchAsync.js
        ├── jwt.js
        └── withTransaction.js       # BEGIN/COMMIT/ROLLBACK wrapper around a pooled connection
```

## Setup

```bash
npm install
cp .env.example .env        # fill in DB_USER, DB_PASSWORD, JWT_SECRET, etc.
npm run db:init              # creates the database + tables from schema.sql, seeds 1 venue
npm run dev                  # node --watch server.js
```

`db:init` connects without selecting a database first (since `schema.sql` itself runs
`CREATE DATABASE IF NOT EXISTS`), then executes the whole file as a multi-statement query.
Safe to re-run — every `CREATE TABLE` uses `IF NOT EXISTS`.

## Schema (mirrors the Chapter 4 ERD)

`roles` → `users` → `venues` → `events` → `registrations` / `waitlist` → `check_ins`, plus
an immutable `audit_log`. Foreign keys, `UNIQUE` constraints, and `CHECK` constraints are
used throughout — not just left to the application layer — for example:

- `users.email` has a `CHECK` constraint requiring `LIKE '%@strathmore.edu'`, as a second
  line of defense behind the application-layer regex in `userModel.js`.
- `registrations` has `UNIQUE (event_id, user_id)` — the database itself refuses a second
  confirmed registration row for the same student/event pair, even if application logic
  were ever bypassed.
- `venues.max_capacity` is the safety ceiling; `eventModel.createEvent` checks the
  requested event capacity against it inside a transaction before insert.

## How the atomic RSVP/waitlist logic actually works

This is the part worth understanding closely, since it's the system's core business rule.

**The concurrency problem:** two students click "Register" for the last open seat at the
same instant. A naive `SELECT count(*) ...` then `if count < capacity INSERT` has a race
window between the read and the write — both requests could read "1 seat left" before
either commits, and both would insert, silently exceeding capacity.

**The fix — row-level locking inside a transaction** (`src/models/eventModel.js`,
`rsvpToEvent`):

```js
await withTransaction(async (conn) => {
  const [eventRows] = await conn.query('SELECT * FROM events WHERE id = ? FOR UPDATE', [eventId]);
  // ... count current attendees, decide confirmed vs waitlisted, INSERT ...
});
```

`SELECT ... FOR UPDATE` takes an **exclusive row lock** on that event's row for the
duration of the transaction. If a second request tries to RSVP the *same* event while the
first transaction is still open, MySQL (InnoDB) blocks the second request's `SELECT ... FOR
UPDATE` until the first transaction commits or rolls back. This serializes concurrent RSVPs
for one event into a strict queue — exactly the ACID isolation guarantee your proposal's
NFR-06 (Data Integrity) and the "MySQL ensures the seat is given to the first person
correctly" justification in Section 3.5.3 describe. Requests for *different* events are
unaffected and proceed fully in parallel, since the lock is scoped to that one row.

**Waitlist promotion on cancellation** (`cancelRsvp`) follows the same pattern: cancelling
a confirmed registration and promoting the next waitlisted user (lowest `position`) happen
inside one transaction, so a crash or error between the two steps rolls back both — you
never end up with a cancelled seat that wasn't backfilled, or a promotion that wasn't
matched by a real vacancy.

Waitlist ordering itself is a plain integer `position` column, re-sequenced (`position - 1`
for everyone behind the removed entry) on every dequeue, rather than relying on row
insertion order — which SQL does not guarantee without an explicit `ORDER BY`.

## Error handling

Controllers throw `AppError` for expected/operational failures ("event is full", "already
registered"). `catchAsync` forwards any thrown or rejected error to `next()`, and
`errorMiddleware.js` translates raw `mysql2` driver error codes (`ER_DUP_ENTRY`,
`ER_NO_REFERENCED_ROW_2`, `ER_CHECK_CONSTRAINT_VIOLATED`, connection failures, etc.) into
clean, consistent JSON responses — so a database-level constraint violation never leaks
raw table/column names to the client.

## API summary

| Method | Route | Access | Description |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register (forced role: Student) |
| POST | `/api/auth/login` | Public | Login, returns JWT + user |
| GET | `/api/auth/me` | Private | Current authenticated user |
| POST | `/api/auth/logout` | Private | Stateless logout |
| GET | `/api/venues` | Public | List approved campus venues |
| POST | `/api/venues` | Admin | Register a new venue |
| GET | `/api/events` | Public | List events (filters: category, department, status, upcomingOnly, page, limit) |
| GET | `/api/events/:id` | Public | Single event with venue + organizer joined in |
| POST | `/api/events` | Staff/Organizer, Admin | Create event (capacity checked against venue max) |
| PATCH | `/api/events/:id` | Owner or Admin | Update event |
| DELETE | `/api/events/:id` | Owner or Admin | Delete event |
| POST | `/api/events/:id/rsvp` | Authenticated | RSVP — confirms or waitlists (transactional) |
| DELETE | `/api/events/:id/rsvp` | Authenticated | Cancel RSVP — auto-promotes next waitlisted user |
| GET | `/api/events/:id/roster` | Owner or Admin | Full attendee + waitlist roster |
