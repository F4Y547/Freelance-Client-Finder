# Architecture

ClientFinder is a single Next.js application with a SQLite database, a local Docker scraper, and
optional integrations for AI, email, billing, and error tracking. This document explains how the
pieces fit together and where the trust boundaries are.

---

## 1. Runtime topology

```mermaid
flowchart LR
  subgraph Public["Public internet"]
    Visitor["Visitor / freelancer"]
  end

  subgraph Edge["TLS edge"]
    Proxy["Reverse proxy or Cloudflare Tunnel<br/>clientfinder.online → landing<br/>app.clientfinder.online → app"]
  end

  subgraph Node["Next.js process"]
    MW["middleware.ts<br/>host split · JWT · rate limits"]
    RSC["Server components<br/>dashboard pages"]
    API["Route handlers<br/>/api/*"]
  end

  subgraph Local["Private / localhost"]
    DB[("SQLite<br/>prisma/dev.db")]
    Scraper["google-maps-scraper<br/>127.0.0.1:8080"]
  end

  subgraph External["External services (optional)"]
    AI["OpenAI-compatible AI"]
    SMTP["User SMTP mailbox"]
    Stripe["Stripe"]
    Sentry["Sentry"]
    Nominatim["Nominatim geocoder"]
  end

  Visitor --> Proxy --> MW
  MW --> RSC
  MW --> API
  API --> DB
  RSC --> DB
  API --> Scraper
  API --> AI
  API --> SMTP
  API --> Stripe
  API --> Sentry
  API --> Nominatim
```

### Two-origin split

One deployment serves two hostnames:

| Host | Serves |
| :--- | :--- |
| `clientfinder.online` (+ `www`) | Marketing landing page, terms, privacy, static assets |
| `app.clientfinder.online` | Login, registration, dashboard, API routes |

`src/middleware.ts` reads the `Host` header and redirects anything outside the landing allowlist
to `APP_ORIGIN`. Browsers cannot forge `Host`, and Cloudflare passes it through unchanged. On
localhost the split is bypassed so development and tests use one origin.

### Why one process?

A freelancer's workload is bursty and small. A single Node process keeps deployment, backups, and
debugging simple. The tradeoff is that in-memory rate limiting and SQLite writes are per-instance;
horizontal scaling requires a shared rate-limit store and Postgres. The schema avoids
SQLite-specific column types to keep that migration straightforward.

---

## 2. Request lifecycle

1. **Middleware** (`src/middleware.ts`)
   - Applies the host split.
   - Rate-limits credential endpoints (10/min), reset-token guesses (5/min), and API routes
     (100/min).
   - Verifies the `token` cookie for dashboard pages and non-auth API routes.
   - Rejects tokens without a `ver` claim, which keeps session revocation consistent with
     `/api/auth/me`.
2. **Route handler** (`src/app/api/**/route.ts`)
   - Parses the body with Zod.
   - Resolves the user from the JWT.
   - Checks ownership of the object being read or mutated.
   - Runs Prisma queries and returns a JSON response.
3. **Server component** (`src/app/(dashboard)/**/page.tsx`)
   - Reads the session, loads data, and renders the dashboard shell.
   - Client components handle mutations through the same API routes.

Errors are captured by `captureRouteError` and forwarded to Sentry when a DSN is configured.

---

## 3. Data model

```mermaid
erDiagram
  User ||--o| FreelancerProfile : has
  User ||--o{ Lead : owns
  User ||--o{ Campaign : runs
  User ||--o{ EmailAccount : connects
  User ||--o{ EmailTemplate : owns
  User ||--o{ Notification : receives
  User ||--o{ AuditLog : writes
  User ||--o| Subscription : subscribes

  FreelancerProfile ||--o{ FreelancerSkill : lists
  FreelancerProfile ||--o{ FreelancerService : offers
  FreelancerProfile ||--o{ Portfolio : shows
  FreelancerProfile ||--o{ SavedLocation : targets
  FreelancerProfile ||--o{ Opportunity : receives

  Skill ||--o{ FreelancerSkill : tagged
  Skill ||--o{ SkillService : maps
  Service ||--o{ SkillService : maps
  Service ||--o{ FreelancerService : offered

  Business ||--o{ BusinessObservation : has
  Business ||--o{ Opportunity : generates
  Business ||--o{ Lead : becomes

  Campaign ||--o{ Lead : groups
  Opportunity ||--o{ Lead : qualifies

  Lead ||--o{ Outreach : receives
  Lead ||--o{ FollowUp : schedules
  Lead ||--o{ Task : tracks
  Lead ||--o{ LeadStatusHistory : records

  EmailAccount ||--o{ Outreach : sends
  EmailTemplate ||--o{ Outreach : renders
  Outreach ||--o{ OutreachEvent : emits
  Outreach ||--o{ FollowUp : triggers

  BillingPlan ||--o{ Subscription : prices
```

Key constraints:

- `Lead` is unique per `(userId, businessId)` — a retry or double-click cannot create duplicates.
- `FollowUp` is unique per `(leadId, scheduledAt)` — the same reminder cannot be created twice.
- `Subscription` is unique per user and carries the Stripe subscription id.
- `ScrapeJob` records the user who started a shared-queue scraper job, so one user cannot poll or
  ingest another user's job.

The full schema lives in [`prisma/schema.prisma`](../prisma/schema.prisma).

---

## 4. Opportunity scoring

Every business is scored against the freelancer's profile on a 100-point scale:

| Signal | Max | What it measures |
| :--- | ---: | :--- |
| Service relevance | 30 | Skill/service overlap and category fit |
| Business need signals | 20 | Missing website, SEO/design/technical observations |
| Contactability | 15 | Email, phone, and website availability |
| Business quality | 10 | Rating and review count |
| Location fit | 10 | Distance from the freelancer's target area |
| Website signals | 10 | Website presence and detected technical issues |
| Data freshness | 5 | How recently the business data was retrieved |
| **Total** | **100** | |

Priority bands:

| Score | Priority |
| ---: | :--- |
| 90–100 | `HOT` |
| 80–89 | `HIGH` |
| 65–79 | `MEDIUM` |
| 50–64 | `LOW` |
| 0–49 | `DISQUALIFIED` |

Each result carries the evidence strings and reasoning that produced the score, plus a
recommended service and suggested pitch. The implementation is in
[`src/lib/scoring.ts`](../src/lib/scoring.ts).

---

## 5. Discovery pipeline

```mermaid
sequenceDiagram
  participant U as User
  participant App as Next.js API
  participant DB as SQLite
  participant S as Scraper (Docker)
  participant N as Nominatim

  U->>App: POST /api/scrape (keywords, location, radius, depth)
  App->>App: Validate + health-check scraper
  App->>S: Reject if an active job exists
  App->>N: Resolve location to lat/lon (unless supplied)
  App->>S: Create job
  App->>DB: ScrapeJob (id, userId, RUNNING)
  loop Poll
    U->>App: GET /api/scrape/:id
    App->>S: Job status
  end
  U->>App: POST /api/scrape/:id/ingest
  App->>S: Download results CSV
  App->>DB: Upsert provider, categories, businesses (deduped)
  App-->>U: created / updated / skipped
```

Scoring is computed on the fly for every business returned by Find Clients, and persisted as an
`Opportunity` row when the user saves a lead or a campaign discovers one. The scraper itself only
supplies business facts; the scoring engine is deterministic and runs in the app process.

The scraper is a **single shared queue** with no notion of an owner, so the app records the
starting user in `ScrapeJob` and enforces ownership on every status, ingest, and delete call.
Only one job may run at a time; the API returns `409` if one is already active.

The scraper container has no built-in authentication. `docker-compose.yml` binds it to
`127.0.0.1:8080`; that localhost binding is the security boundary. Never publish the port.

---

## 6. Outreach pipeline

```mermaid
sequenceDiagram
  participant U as User
  participant App as Next.js API
  participant AI as AI provider (optional)
  participant DB as SQLite
  participant M as SMTP mailbox
  participant W as Email webhook

  U->>App: Generate draft for a lead
  App->>App: Build facts + evidence prompt
  App->>AI: Chat completion (JSON schema)
  alt AI unavailable or invalid
    App->>App: Use deterministic template
  end
  App->>DB: Store Outreach (DRAFT)
  U->>App: Approve + send
  App->>App: Check daily plan limit + suppression list
  App->>M: Nodemailer send
  App->>DB: Mark SENT + timestamp
  W->>App: Delivered / bounced / replied (HMAC)
  App->>DB: Update status + event
```

Design choices:

- **AI is optional.** `AI_PROVIDER` unset, `off`, or a failing provider falls back to templates.
  The model reply is validated with Zod and sanitized before storage.
- **The user's mailbox is the sender.** SMTP passwords are encrypted with AES-256-GCM under a key
  derived from `APP_SECRET` (or `JWT_SECRET` as a fallback).
- **Sending is guarded.** Daily limits come from the user's plan, the suppression list is checked
  before send, and unsubscribe links are signed.
- **Webhooks are authenticated.** Inbound email events use HMAC-SHA256 with a five-minute
  timestamp window and timing-safe comparison. Stripe events use the Stripe SDK's signature
  verification.

---

## 7. Security boundaries

| Boundary | Control |
| :--- | :--- |
| Browser session | httpOnly, `SameSite=Lax`, `Secure` in production; JWT with `tokenVersion` |
| Credential endpoints | 10 requests/minute per IP; reset-token guesses capped at 5/minute |
| API routes | 100 requests/minute; JWT required outside the public allowlist |
| Object access | Every lead, campaign, outreach, mailbox, and scrape job is scoped to its owner |
| Admin routes | `role === "ADMIN"` checked server-side |
| Webhooks | Stripe signature verification; email HMAC + timestamp + timing-safe compare |
| Secrets at rest | SMTP passwords AES-256-GCM; `.env`, databases, cookies, and logs gitignored |
| HTTP headers | CSP, HSTS (production), frame denial, nosniff, strict referrer, permissions policy |
| Scraper | Bound to `127.0.0.1`; no public exposure |
| Database | Local file; no network listener |

### Known operational limits

- Rate limiting is in-memory and per-process. A multi-instance deployment needs Redis or another
  shared store.
- SQLite allows one writer at a time. It is appropriate for a single-instance freelancer tool; use
  Postgres for a team or multi-tenant deployment.
- Gmail and Outlook OAuth are not implemented. The supported mailbox path is SMTP.
- The landing/app host split depends on a correct `Host` header from the reverse proxy.

---

## 8. Operational notes

- **Backups:** copy `prisma/dev.db` (or the configured SQLite file) on a schedule and before
  migrations. The file is the entire database.
- **Migrations:** `prisma db push` is used for the local workflow. For production, switch to
  `prisma migrate deploy` once the schema is stable.
- **Observability:** set both `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` to capture server and
  browser errors. `SENTRY_DEBUG=1` logs transport results during setup.
- **Email deliverability:** configure SPF, DKIM, and DMARC before real outreach. Keep volume
  modest and warm up new domains.
- **Scraper hygiene:** one job at a time, low depth for repeated runs, and a proxy for larger
  jobs. Scraping Google Maps is subject to Google's Terms of Use; treat results as leads to
  verify, not a redistributable dataset.
