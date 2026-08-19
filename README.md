# Email Job Scheduler

A production-grade email scheduling service. Requests come in via a REST API, get
persisted to Postgres, and are scheduled for exact delivery times using BullMQ
(Redis-backed delayed jobs — **no cron polling**). A worker process sends them
through Ethereal (fake SMTP), enforces per-sender and global hourly rate limits,
and survives restarts without losing or duplicating a single email. A Next.js
dashboard (Google-authenticated) lets you compose, schedule, and monitor sends.

```
/backend    Express API + BullMQ worker + Prisma/Postgres + rate limiter
/frontend   Next.js (App Router) dashboard, NextAuth Google login
docker-compose.yml   Redis (AOF-persisted) + Postgres for local dev
```

---

## 1. Setup

### Prerequisites
- Node.js 20+
- Docker (for `docker-compose up`) — or local Redis 7+ / Postgres 15+ if you'd
  rather not use Docker (see [Running without Docker](#running-without-docker))

### Steps

```bash
# 1. Install all workspace deps (root, backend, frontend)
npm install

# 2. Start infra
npm run infra:up          # docker compose up -d  (redis --appendonly yes, postgres)

# 3. Configure env
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
# edit backend/.env and frontend/.env.local — see "Environment variables" below

# 4. Set up the database
npm run prisma:migrate --workspace backend   # creates tables
npm run seed --workspace backend             # seeds the Sender row (see Ethereal setup)

# 5. Run everything (3 separate terminals)
npm run dev:backend --workspace backend      # or: npm run dev:backend (root script)
npm run dev:worker --workspace backend
npm run dev:frontend --workspace frontend
```

Then visit `http://localhost:3000`, sign in with Google, and you're at the
dashboard. The API is at `http://localhost:4000`.

### Ethereal setup

[Ethereal](https://ethereal.email) is a fake SMTP service made for testing —
emails are "sent" but never actually delivered; you view them in a web inbox.

`backend/prisma/seed.ts` seeds a single `Sender` row (see
[trade-offs](#6-known-trade-offs--assumptions) for why there's only one):

- If `ETHEREAL_USER` / `ETHEREAL_PASS` are already set in `backend/.env`, it
  uses those.
- If not, it calls `nodemailer.createTestAccount()` to generate a fresh
  Ethereal account automatically and prints the credentials — copy those into
  `backend/.env` so the same sender persists across restarts (otherwise
  re-running seed spins up a brand new account each time).

After sending, view previews at **https://ethereal.email/messages** by
logging in with the generated credentials.

### Running without Docker

If Docker isn't available, run Redis and Postgres directly:
```bash
redis-server --port 6379 --appendonly yes
# and a local Postgres instance with a database matching DATABASE_URL
```
This is exactly how the backend in this repo was developed and tested (no
Docker daemon in that environment) — `docker-compose.yml` remains the
intended path and was written and reviewed as the real deliverable.

---

## 2. Environment variables

### `backend/.env`
| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Prisma) |
| `REDIS_URL` | Redis connection string (BullMQ broker) |
| `PORT` | API server port (default `4000`) |
| `FRONTEND_ORIGIN` | CORS allow-origin for the dashboard |
| `WORKER_CONCURRENCY` | Concurrent jobs the BullMQ worker processes |
| `MIN_DELAY_MS` | Floor spacing between sends, enforced via BullMQ's `limiter: { max: 1, duration: MIN_DELAY_MS }` |
| `MAX_EMAILS_PER_HOUR` | Hard ceiling across **all** senders combined, per clock hour |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | Ceiling per sender, per clock hour — a batch's own `hourlyLimit` can only tighten this, never exceed it |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Same Google OAuth app as the frontend (informational — auth itself is enforced via the proxy + internal key below, see [Auth flow](#auth-flow)) |
| `ETHEREAL_USER` / `ETHEREAL_PASS` | Fake SMTP credentials (see seed script above) |
| `SESSION_SECRET` | Reserved for future backend session use |
| `INTERNAL_API_KEY` | Shared secret with `frontend/.env.local`'s `INTERNAL_API_KEY` — every route except `/api/health` rejects requests missing this header. Generate with `openssl rand -hex 32`. |

### `frontend/.env.local`
| Var | Purpose |
|---|---|
| `NEXTAUTH_URL` | `http://localhost:3000` in dev |
| `NEXTAUTH_SECRET` | Random secret for NextAuth JWT signing (`openssl rand -base64 32`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | From [Google Cloud Console](https://console.cloud.google.com/apis/credentials) — add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI |
| `BACKEND_URL` | Backend base URL — server-only, no `NEXT_PUBLIC_` prefix. The browser never calls the Express API directly; see [Auth flow](#auth-flow). |
| `INTERNAL_API_KEY` | Must match `backend/.env`'s `INTERNAL_API_KEY` exactly |

---

## 3. Architecture

### Auth flow

The browser **never talks to the Express API directly** — every call from
`lib/api.ts` hits a same-origin Next.js route (`/api/backend/...`,
implemented in `app/api/backend/[...path]/route.ts`), which:

1. Calls `getServerSession(authOptions)`. No session → `401`, and nothing
   downstream is touched.
2. Forwards the request to `BACKEND_URL` server-side, attaching an
   `x-internal-api-key` header.
3. The Express side (`requireInternalKey` middleware) rejects any request —
   from anyone, anywhere — that doesn't carry the matching key. `/api/health`
   is the one exception, left open for infra/uptime checks.

This is a standard BFF (backend-for-frontend) proxy pattern, chosen over
verifying the raw NextAuth JWT directly in Express for a practical reason:
NextAuth's session cookie is `httpOnly` by design — client JS (and thus
`lib/api.ts`, which runs in the browser) never has access to the raw token
to forward as a Bearer header even if it wanted to. Routing through a
same-origin Next.js server route sidesteps that entirely: the cookie is
read server-side where NextAuth already knows how to decode it, and the
Express API is protected by a completely separate secret that never reaches
the browser. Net effect: reaching Postgres/BullMQ requires *both* a valid
Google-authenticated session *and* knowledge of `INTERNAL_API_KEY` — the
raw backend port is not a usable attack surface on its own.

### Scheduling flow (`POST /api/schedule`)

1. Validate the payload (subject, body, recipients array or raw CSV/text,
   startTime, delayBetweenEmailsMs, optional hourlyLimit).
2. Normalize recipients: parse array + raw text, lowercase, regex-validate,
   **dedupe** (required — `idempotencyKey` is unique per `batchId:email`).
3. Create one `Batch` row, then `createMany` one `EmailJob` row per recipient
   — `status='pending'`, `bullJobId=null`, `scheduledAt = startTime + index *
   delayBetweenEmailsMs`.
4. `emailQueue.addBulk(...)` enqueues one BullMQ delayed job per recipient,
   with `delay` computed from `scheduledAt`, and `jobId` set to the
   `EmailJob.id` — deterministic, so re-adding it is always a safe no-op.
5. Once every job is confirmed enqueued, a single bulk `UPDATE` flips those
   rows to `status='scheduled'` and sets `bullJobId = id`.

Steps 3 and 4/5 are intentionally ordered: **the durable Postgres row always
exists before anything is enqueued.** That ordering is what makes restart
recovery possible (next section).

### Restart-persistence flow

Two independent layers protect against data loss on a crash or restart:

1. **Redis AOF** (`--appendonly yes` in `docker-compose.yml`) — BullMQ's
   queue state (delayed jobs, their `delay`, retry state) is durable across a
   Redis restart, not just in-memory.
2. **Boot-time reconciliation** (`backend/src/services/reconciliation.ts`,
   run once from `server.ts` before the API starts listening) — covers the
   narrow crash window *between* the Postgres write and the BullMQ enqueue
   being confirmed (step 3 → step 4 above). On boot:
   - Find every `EmailJob` still `status='pending'`.
   - For each, check whether BullMQ already has that job (`getJob(id)`,
     using the deterministic jobId-equals-row-id convention).
     - If yes: the crash happened *after* the enqueue but *before* the
       status flip — just fix up the row (`status='scheduled'`).
     - If no: the crash happened *before* the enqueue completed — enqueue it
       now, with whatever delay is left until `scheduledAt` (0 if that time
       has already passed, so it sends immediately).

This guarantees every row that was ever durably written eventually gets a
BullMQ job — nothing is silently lost. Combined with the idempotency guards
below, nothing is double-sent either, even if reconciliation and a
still-running worker briefly overlap.

### Rate-limiting flow

Two independent knobs, both enforced by the **worker**, not at schedule time
(scheduling just computes the naive `index * delay` times — the worker is
what actually paces and caps sends):

- **`MIN_DELAY_MS`** — a floor on spacing between *any* two sends, enforced
  via BullMQ's own `limiter: { max: 1, duration: MIN_DELAY_MS }` on the
  `Worker`, as opposed to manual `sleep()` calls.
- **Hourly caps** (`MAX_EMAILS_PER_HOUR`, `MAX_EMAILS_PER_HOUR_PER_SENDER`,
  optional per-batch `hourlyLimit`) — enforced via **fixed clock-hour
  buckets** in Redis: keys `rate:{senderId}:{YYYY-MM-DDTHH}` and
  `rate:global:{YYYY-MM-DDTHH}`. Before sending, the worker runs a single Lua
  script (`rateLimiter.ts`) that atomically checks both counters against
  their limits and, only if neither is at capacity, increments both and
  `EXPIRE`s them. Doing the check-and-increment as one atomic script (rather
  than separate `GET`/`INCR` calls) is what keeps this correct under
  `WORKER_CONCURRENCY > 1` — two workers racing on the same bucket can't
  both read "9 of 10 used" and both proceed.
  - The **effective per-sender limit** for a batch is
    `min(batch.hourlyLimit, MAX_EMAILS_PER_HOUR_PER_SENDER)` — a batch can
    tighten the sender's cap, never raise it.
  - The cap is **per sender per hour, shared across all batches** — not
    reset per batch. Two batches from the same sender in the same hour
    compete for the same quota.
- **When a job hits the cap** — this is *not* a failure. The current BullMQ
  job completes normally; a new one is enqueued for the next hour bucket via
  a resequencing counter (`reseq:{batchId}:{targetHourBucket}`, atomic
  `INCR`/`EXPIRE`) that hands out sequential slots to jobs from the same
  batch as they arrive at this bump step — which tracks arrival in original
  `sequence` order closely enough (BullMQ surfaces delayed jobs in
  `scheduledAt` order) to preserve relative send order without a
  batch-wide lock. Slots are spaced by
  `max(batch.delayBetweenEmailsMs, MIN_DELAY_MS)`. If the next hour is
  *also* full by the time that job is attempted, it cascades forward again —
  self-correcting, no special-casing needed.

### Idempotency

Two independent guards ensure a redelivered/duplicated BullMQ job never
double-sends:
1. **DB-level**: `EmailJob.idempotencyKey` is `UNIQUE` (`batchId:email`).
2. **Runtime**: the worker checks `EmailJob.status !== 'sent'` immediately on
   pickup, and again immediately before the actual `sendMail()` call (a
   second check to close the gap where another worker sent it between the
   first check and the rate-limit reservation).

Retries/backoff (`attempts: 3`, exponential) handle transient SMTP failures.
A job is only marked `status='failed'` in Postgres once BullMQ's `attempts`
are exhausted (the `worker.on('failed', ...)` listener checks
`attemptsMade >= attemptsAllowed`) — intermediate retries don't prematurely
mark a row failed.

---

## 4. Features checklist

**Backend**
- [x] Prisma models: `Sender`, `Batch`, `EmailJob` (all fields from the spec, including `idempotencyKey UNIQUE`)
- [x] `POST /api/schedule` — recipients array or raw CSV/text, computes `delay` per recipient, enqueues via BullMQ
- [x] `GET /api/emails/scheduled` — paginated pending/scheduled jobs
- [x] `GET /api/emails/sent` — paginated sent/failed jobs
- [x] `GET /api/health` — DB + Redis connectivity check
- [x] `WORKER_CONCURRENCY` configurable via env
- [x] `MIN_DELAY_MS` enforced via BullMQ's `limiter` option (not manual sleeps)
- [x] `MAX_EMAILS_PER_HOUR` / `MAX_EMAILS_PER_HOUR_PER_SENDER` via Redis `INCR`+`EXPIRE` hour buckets, non-failing rate-limit bump into next hour, order preserved via per-batch sequence counter
- [x] Idempotent sends (status check + unique key)
- [x] Redis AOF persistence (`docker-compose.yml`)
- [x] Boot-time reconciliation for the write-then-crash-before-enqueue edge case
- [x] Full `.env.example`
- [x] Every route except `/api/health` requires `INTERNAL_API_KEY` — see [Auth flow](#auth-flow)
- [x] Automated tests (`npm test --workspace backend`) — rate limiter, reconciliation, schedule route (see [Testing](#5-testing))

**Frontend**
- [x] Google OAuth login (NextAuth) → `/dashboard`, route-protected via middleware and a same-origin proxy that gates every backend call on the session (see [Auth flow](#auth-flow))
- [x] Header: avatar, name, email, logout
- [x] Tabs: Scheduled / Sent, + Compose New Email button
- [x] Compose modal: subject, body, CSV/text upload parsed client-side with papaparse + "N email addresses detected", start time, delay, hourly limit
- [x] Scheduled table + Sent table: loading and empty states, status badges, pagination
- [x] `/components/ui` (Button, Input+Textarea, Table, Modal, Badge) and `/components/dashboard` (Header, ComposeModal, ScheduledTable, SentTable, Pagination)
- [x] Typed API client (`lib/api.ts`) + shared types (`/types`)

**Deliverables**
- [x] `docker-compose.yml` for Redis + Postgres
- [x] This README
- [x] `backend/scripts/bulkTest.ts` — schedules 1000+ recipients and watches the rate-limit bump happen live (`npm run bulk-test --workspace backend`)

---

## 5. Testing

```bash
npm test --workspace backend
```

Runs against a **separate** database and Redis DB index (see
`backend/.env.test` — dummy values, safe to commit) so it never touches the
data you see in the dashboard:
- `DATABASE_URL` → `email_scheduler_test` (auto-created by the `pretest`
  script, which also runs `prisma migrate deploy` against it)
- `REDIS_URL` → `redis://localhost:6379/1` (DB index 1, vs. the app's
  default index 0)

Coverage is deliberately integration-style rather than mocked — these are
the paths where a mock would hide the actual bug:
- **`tests/rateLimiter.test.ts`** — hour-bucket math, and the atomic
  Lua check-and-reserve script against a real Redis (allows up to the limit,
  denies beyond it without over-incrementing, denies on global cap even
  when the sender has room, resequencing hands out sequential slots per
  batch+hour).
- **`tests/reconciliation.test.ts`** — inserts a `pending` `EmailJob` row
  with no matching BullMQ job (simulating the crash-before-enqueue case)
  and asserts `reconcilePendingJobs()` enqueues it and fixes up the row;
  also covers the "job already exists, don't double-enqueue" branch.
- **`tests/schedule.route.test.ts`** — `supertest` against the real Express
  `app`: the internal-key gate, validation errors, dedup + spacing math on
  created rows, the CSV/raw-text recipient path, and the no-Sender-seeded
  503 case.

No tests cover the frontend or the actual Ethereal send (that's exercised
live — see [Setup](#1-setup)).

---

## 6. Known trade-offs & assumptions

These were resolved as explicit decisions during scoping (see conversation),
recorded here for anyone auditing the code:

- **Single Ethereal sender, seeded at boot.** `Sender` is modeled as a table
  (ready for multiple senders), but `POST /api/schedule` doesn't take a
  `senderId` — it always uses the one seeded row. No sender-management UI.
- **Rate-limit window is fixed clock-hour buckets** (`rate:{sender}:{YYYY-
  MM-DDTHH}`), not a rolling 60-minute window. Simpler and deterministic;
  the trade-off is a send at `2:59:59` and one at `3:00:01` count against
  different buckets even though they're 2 seconds apart.
- **`hourlyLimit` can only tighten, not raise, the per-sender env limit** —
  `effectiveLimit = min(batch.hourlyLimit, MAX_EMAILS_PER_HOUR_PER_SENDER)`.
  A batch can't schedule its way past the system-wide sender cap.
- **CSV/recipient format is single-column, no header** — one email per
  line (or comma-separated). No name/personalization column.
- **Recipients are deduped per batch** (case-insensitive) — required by the
  unique `idempotencyKey` constraint. Submitting the *same* list in two
  separate `POST /api/schedule` calls creates two batches and sends twice —
  idempotency here protects against BullMQ *redelivering* a given job, not
  against the user resubmitting the same batch.
- **`INTERNAL_API_KEY` is one shared static secret, not a per-user token.**
  Every proxied request looks identical to the Express API regardless of
  which user is signed in — the backend knows "this came through an
  authenticated session" but not *whose*. Fine here since there's no
  per-user data isolation in the data model to begin with (every signed-in
  user sees the same batches); a multi-tenant version would need the proxy
  to forward the user's identity (e.g. as a signed claim) rather than just a
  shared key.
- **Reconciliation runs once, on API server boot only** (not from the worker
  process). If you only ever run the worker without ever starting the API
  process, reconciliation never fires. In practice both are always started
  together (see setup steps).
- **No CI pipeline** — `npm test` isn't wired to GitHub Actions or similar,
  just runnable locally (see [Testing](#5-testing)).
- **Development happened against local Redis/Postgres installs, not
  Docker** — the sandbox this was mostly built in didn't have a Docker
  daemon available (see [Running without Docker](#running-without-docker)).
  `docker-compose.yml` itself has since been run end-to-end (`docker compose
  up`, both services healthy, migrations + seed applied, a real email sent
  and delivered through it) and needed no changes — it just works.
- **The live deployment's worker runs on a local machine, not in the
  cloud** — see [Deployment](#7-deployment) for why (every free-tier PaaS
  tried blocks outbound SMTP) and exactly what that means.

---

## 7. Deployment

Live: frontend on Vercel, API on Render, Postgres + Redis on Render.

### Why the worker isn't also on Render

Render's free web-service tier silently drops outbound SMTP connections
(both port 587 and 465 to `smtp.ethereal.email` time out — confirmed by
directly inspecting the BullMQ job in Redis: it's correctly picked up,
locked, and retried, the connection attempt itself just never completes).
This is a common anti-abuse policy on free hosting tiers, not a bug in the
app. Railway and Fly.io were also evaluated as hosts for the worker
specifically — both require a verified paid account before provisioning
any compute at all (Railway: expired trial; Fly: card required, then the
account was flagged for manual "high risk" review) — so neither could be
confirmed as an actual fix within the scope of this deployment.

**Given that, the worker runs locally** (`backend/run-production-worker.sh`
+ `backend/.env.production-worker`, gitignored — copy `.env.example` and
point `DATABASE_URL`/`REDIS_URL` at Render's *external* connection strings
instead of internal ones), connected to the same Render-hosted Postgres and
Redis the deployed API uses. A home network doesn't hit the same outbound
block, so this is a fully real, fully working end-to-end path — Vercel →
Render API → local worker → Ethereal — not a simulation. The trade-off is
literal: the worker needs someone's machine running `run-production-worker.sh`
to keep processing the queue.

`backend/Dockerfile.worker` and `backend/fly.toml` are left in the repo,
already written and ready — if Fly's account review clears, `flyctl deploy`
from `backend/` finishes the job properly with no further code changes.

### Standing infrastructure note

Because the local worker has no fixed IP, Render's Postgres and Redis
currently have their IP allow-list set to `0.0.0.0/0` (open to all IPs) so
the worker can reach them from wherever it's running. Both still require
the correct password/token to actually connect — this widens the *network*
surface, not the *auth* surface — but it's a real trade-off worth knowing
about, not a default anyone should carry into an actual production system.
