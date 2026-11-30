<div align="center">

<img src="docs/brand/banner.png" alt="ClientFinder — find your next clients before your competitors do" width="100%" />

<br />

[![CI](https://github.com/F4Y547/Freelance-Client-Finder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/F4Y547/Freelance-Client-Finder/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-087EA4?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io)
[![Postgres](https://img.shields.io/badge/Postgres-18-336791?style=flat-square&logo=postgresql&logoColor=white)](https://neon.tech)
[![Tests](https://img.shields.io/badge/tests-850%2B_passing-16A34A?style=flat-square&logo=jest&logoColor=white)](#testing)

<h3>Find businesses. Get clients. Grow.</h3>

<p>
  ClientFinder turns Google Maps searches into scored leads, personalized outreach, and a
  pipeline that closes — in one workspace built for freelancers and small agencies.
</p>

<p>
  <a href="https://clientfinder.online"><strong>Live site</strong></a> ·
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="docs/ARCHITECTURE.md"><strong>Architecture</strong></a> ·
  <a href="CONTRIBUTING.md"><strong>Contributing</strong></a> ·
  <a href="SECURITY.md"><strong>Security</strong></a>
</p>

</div>

---

## Why ClientFinder

Most freelancers do not lose clients because they are bad at the work. They lose them because
finding the next client is a second job: searching maps, copying details into a spreadsheet,
guessing who is worth contacting, then rewriting the same email.

ClientFinder collapses that workflow into four steps:

| Stage | What it does |
| :--- | :--- |
| **01 · Discover** | Search real local businesses from Google Maps by keyword, location, radius, category, rating, and contact data. Import or export CSV whenever you want. |
| **02 · Qualify** | Every business gets a transparent 100-point opportunity score across seven signals — service fit, need signals, contactability, quality, location, website gap, and data freshness. |
| **03 · Reach** | Generate personalized drafts with an optional OpenAI-compatible model, fall back to proven templates, and send from your own SMTP mailbox. |
| **04 · Close** | Move deals through a pipeline with stages, follow-ups, tasks, notes, tags, status history, revenue tracking, and analytics. |

The result is a single, self-hostable workspace instead of a stitched-together stack of
scrapers, spreadsheets, CRMs, and email tools.

---

## Product tour

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/dashboard.png" alt="ClientFinder dashboard with lead, campaign, outreach, and revenue metrics" width="100%" />
      <br />
      <sub><strong>Dashboard</strong> — pipeline health at a glance, with quick actions and recent activity.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/find-clients.png" alt="Find Clients screen with map, filters, scored business list, and Google Maps scrape dialog" width="100%" />
      <br />
      <sub><strong>Find Clients</strong> — map and list views, filters, scoring, and one-click Google Maps discovery.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/campaigns.png" alt="ClientFinder campaigns screen with lead generation campaign cards" width="100%" />
  <br />
  <sub><strong>Campaigns</strong> — group discovery around a service, location, and opportunity threshold.</sub>
</p>

---

## Features

### Discovery
- **Google Maps scraping** through a pinned, local Docker container — keyword, coordinates, radius, depth, and optional email extraction.
- **Map + list views** powered by Leaflet and OpenStreetMap, with markers for scored businesses.
- **Filters that matter**: radius, category, minimum opportunity score, website, email, phone, and minimum rating.
- **CSV import and export** for lists you already have, or data you want to take with you.
- **Geocoding** for city names and addresses, so you can search without knowing coordinates.

### Qualification
- **100-point opportunity score** built from seven weighted signals, not a black box.
- **Evidence and reasoning** attached to every score, including the recommended service and a suggested pitch.
- **Priority bands** — `HOT`, `HIGH`, `MEDIUM`, `LOW`, `DISQUALIFIED` — so the next call is obvious.
- **Per-lead rescoring** and score breakdowns available from the lead detail page.

### Outreach
- **AI-assisted drafts** with any OpenAI-compatible endpoint: local Ollama, DeepSeek, OpenAI, or your own gateway.
- **Deterministic template fallback** — if no provider is configured, or the model fails, outreach still works.
- **Template library** with per-template performance analytics and A/B testing.
- **Your own SMTP mailbox** — host, port, TLS, username, and password, verified before saving.
- **AES-256-GCM encryption** for stored SMTP passwords; plaintext credentials never reach the database.
- **Unsubscribe links, suppression list, and bounce/reply webhooks** for responsible sending.
- **Daily send limits by plan** and follow-up scheduling.

### Pipeline & operations
- **Lead pipeline** with ten statuses from `DRAFT` to `WON` / `LOST`, plus `DO_NOT_CONTACT`.
- **Tasks, notes, tags, status history, revenue, and follow-ups** on every lead.
- **Analytics** for leads found, outreach sent, replies, win rate, and revenue.
- **Stripe billing** with Checkout and signature-verified webhooks.
- **Admin console** with audit logs and suppression management.
- **Sentry** error tracking across server, edge, and browser.
- **Security headers** including CSP, HSTS in production, frame denial, and strict referrer policy.

---

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser"]
    UI["Next.js App Router UI<br/>React 19 · Tailwind CSS 4 · Radix UI"]
  end

  subgraph Server["Next.js server"]
    MW["Middleware<br/>JWT session · rate limiting · host routing"]
    API["Route handlers<br/>/api/*"]
    SCORE["Opportunity scoring<br/>7 signals · 100 points"]
    OUTREACH["Outreach engine<br/>AI provider → template fallback"]
  end

  DB[("Postgres / Neon<br/>Prisma ORM")]
  SCRAPER["Google Maps scraper<br/>Docker · 127.0.0.1:8080"]
  SMTP["SMTP mailbox<br/>AES-256-GCM at rest"]
  STRIPE["Stripe<br/>Checkout · signed webhooks"]
  SENTRY["Sentry<br/>errors · traces"]

  UI --> MW --> API
  API --> DB
  API --> SCORE
  API --> OUTREACH
  API --> SCRAPER
  API --> SMTP
  API --> STRIPE
  API --> SENTRY
```

The app runs as **one Next.js process** with two public origins:

- `clientfinder.online` serves the marketing site and legal pages.
- `app.clientfinder.online` serves authentication and the dashboard.

Middleware branches on the `Host` header, so both origins can sit behind a single reverse proxy
or Cloudflare Tunnel. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the request lifecycle,
data model, scoring weights, and security boundaries.

---

## Tech stack

| Layer | Choice | Why |
| :--- | :--- | :--- |
| Framework | **Next.js 16** (App Router, Turbopack) | Server components, route handlers, and one deployable unit |
| UI | **React 19**, **Tailwind CSS 4**, **Radix UI**, **Lucide** | Accessible primitives with a utility-first design system |
| Data | **Prisma 5** + **Postgres (Neon)** | Typed queries with pooled and direct connections for app and migrations |
| Auth | **jose** JWT in httpOnly cookies, **bcryptjs** | Stateless sessions with server-side revocation |
| Maps | **Leaflet** + **OpenStreetMap** | Rich map interactions without a paid map key |
| Scraping | **[gosom/google-maps-scraper](https://github.com/gosom/google-maps-scraper)** (Docker) | Proven upstream engine, pinned for reproducibility |
| Email | **Nodemailer** + SMTP | Send from the user's own domain and reputation |
| AI | Any **OpenAI-compatible** endpoint | Ollama locally, DeepSeek or OpenAI when preferred |
| Billing | **Stripe** Checkout + webhooks | Hosted checkout and event-driven subscription state |
| Observability | **Sentry** | Server, edge, and browser error capture |
| Testing | **Jest** + **ts-jest**, **Playwright** | 62 suites and 850+ tests, plus an end-to-end smoke suite |

---

## Quick start

### Prerequisites

- **Node.js 20.9+** — Node 22 LTS recommended
- **npm 10+**
- **Docker Desktop** — optional, only for the Google Maps scraper
- A Postgres database (a free Neon branch is enough)

### 1. Clone and install

```bash
git clone https://github.com/F4Y547/Freelance-Client-Finder.git
cd Freelance-Client-Finder
npm install
```

### 2. Configure the environment

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Generate strong secrets for `JWT_SECRET` and `APP_SECRET`:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

At minimum, set:

```dotenv
DATABASE_URL="postgresql://user:password@host-pooler.region.aws.neon.tech/neondb?sslmode=require"
DATABASE_URL_UNPOOLED="postgresql://user:password@host.region.aws.neon.tech/neondb?sslmode=require"
JWT_SECRET="<generated-secret>"
APP_SECRET="<generated-secret>"
APP_BASE_URL="http://localhost:3000"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

> `APP_SECRET` encrypts SMTP passwords at rest. If it is omitted, the app falls back to
> `JWT_SECRET`; set both explicitly in production.

### 3. Create the database

```bash
npm run db:push
```

This applies `prisma/schema.prisma` to the database in `DATABASE_URL`. CI and production
use `npx prisma migrate deploy` against the committed migrations instead.

### 4. Start the app

```bash
npm run dev
```

Open **http://localhost:3000**, create an account, and complete your freelancer profile.

### 5. Optional: start the Google Maps scraper

```bash
npm run scraper:up
npm run scraper:status
```

The scraper listens on `127.0.0.1:8080` only. It has no built-in authentication, so do not expose
port `8080` publicly. Stop it with `npm run scraper:down`.

### 6. Optional: load demo data

```bash
npm run db:seed             # skills, services, categories, mappings
npm run db:seed:billing     # Free / Pro / Business plans
npm run db:seed:businesses  # 20 sample Dhaka businesses
```

The seeds are idempotent and safe to re-run. Email templates are seeded only when an
`admin@example.com` user exists.

---

## Configuration

Copy [`.env.example`](.env.example) and fill in only what you need. The app degrades gracefully:
without an AI key it uses templates, without Stripe it runs on the free plan, and without SMTP it
refuses to send outreach rather than silently dropping mail.

| Variable | Required | Purpose |
| :--- | :---: | :--- |
| `DATABASE_URL` | ✅ | Pooled Postgres connection string (Neon) |
| `JWT_SECRET` | ✅ | Signs session tokens; also the fallback encryption key |
| `APP_SECRET` | Recommended | AES-256-GCM key for stored SMTP passwords |
| `APP_BASE_URL` | ✅ | Canonical app origin used in auth and reset links |
| `NEXT_PUBLIC_APP_URL` | ✅ | Public app origin used by the browser |
| `SCRAPER_BASE_URL` | Optional | Google Maps scraper endpoint (default `http://localhost:8080`) |
| `EMAIL_WEBHOOK_SECRET` | Recommended | HMAC secret for inbound bounce/reply webhooks |
| `TRUSTED_PROXY` | Production | Set to `1` behind Cloudflare so rate limiting uses `CF-Connecting-IP` |
| `EMAIL_TRANSPORT` | Optional | `smtp`, `resend`, `dry-run`, or unset |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Optional | Shared relay when a mailbox has no SMTP settings |
| `RESEND_API_KEY` / `RESEND_FROM` | Optional | Transactional mail such as password resets |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Optional | Subscription billing |
| `AI_PROVIDER` / `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | Optional | Outreach generation |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Optional | Error tracking |
| `E2E_USER_EMAIL` / `E2E_USER_PASSWORD` / `E2E_BASE_URL` | Optional | Playwright smoke tests |

### AI outreach

The default local setup uses Ollama:

```dotenv
AI_PROVIDER="custom"
AI_BASE_URL="http://localhost:11434/v1"
AI_API_KEY="ollama"
AI_MODEL="qwen2.5:3b"
```

Or use DeepSeek:

```dotenv
AI_PROVIDER="deepseek"
DEEPSEEK_API_KEY="sk-..."
AI_MODEL="deepseek-flash"
```

Any OpenAI-compatible endpoint works. If the provider is unavailable, the request falls back to
the template engine — outreach never hard-fails because a model is down.

### Email deliverability

Before sending real outreach, configure SPF, DKIM, and DMARC for the sending domain. The full
checklist lives in [`.env.example`](.env.example). Use a dedicated sending domain, warm it up
gradually, and keep volume modest.

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the development server on `http://localhost:3000` |
| `npm run build` | Create an optimized production build |
| `npm start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Jest suite (62 suites, 850+ tests) |
| `npm run test:e2e` | Run the Playwright smoke suite against a running app |
| `npm run db:push` | Apply the Prisma schema to the configured Postgres database |
| `npm run db:seed` | Seed skills, services, categories, and mappings |
| `npm run db:seed:billing` | Seed Free / Pro / Business plans |
| `npm run db:seed:businesses` | Seed 20 sample businesses |
| `npm run scraper:up` | Start the Google Maps scraper container |
| `npm run scraper:down` | Stop the scraper container |
| `npm run scraper:status` | List scraper jobs |

---

## Project structure

```text
.
├── prisma/                 # Schema, migrations and seeds
├── public/                 # Logo and product imagery
├── docs/                   # Architecture, brand assets, screenshots
├── scripts/                # Vendored Google Maps scraper kit
├── e2e/                    # Playwright smoke tests
├── tests/                  # 62 Jest suites (routes, security, UI contracts)
├── src/
│   ├── app/
│   │   ├── (auth)/         # Login, register, forgot/reset password
│   │   ├── (dashboard)/    # Dashboard, find clients, leads, campaigns, outreach…
│   │   ├── api/            # Route handlers for every product surface
│   │   ├── privacy/        # Legal pages
│   │   └── terms/
│   ├── components/         # UI primitives, layout, marketing, maps
│   ├── hooks/              # Client-side hooks
│   ├── lib/                # Auth, scoring, AI, SMTP, Stripe, scraper, Sentry
│   ├── types/              # Shared TypeScript types
│   └── middleware.ts       # Auth, rate limiting, and host routing
├── .github/                # CI, issue templates, PR template
├── docker-compose.yml      # Google Maps scraper
└── package.json
```

---

## Testing

```bash
npm test
```

The suite covers authentication and session revocation, route authorization, lead ownership,
scoring, CSV import/export, billing webhooks, email webhook signatures, scraper ingestion,
accessibility contracts, and security regressions.

```text
Test Suites: 62 passed, 62 total
Tests:       5 skipped, 850 passed, 855 total
```

The five skipped tests are live-scraper checks that require the Docker container. For an
end-to-end pass, start the app and run:

```bash
npm run test:e2e
```

Set `E2E_USER_EMAIL` and `E2E_USER_PASSWORD` for a dedicated test account before running the
signed-in smoke tests.

---

## Security

Security is treated as a product feature, not a checklist:

- **Sessions** — JWT in an httpOnly, `SameSite=Lax` cookie; `Secure` in production; a
  `tokenVersion` claim invalidates every existing session on logout or password reset.
- **Rate limits** — 10 requests/minute on credential endpoints, 5 guesses/minute on reset-token
  consumption, and 100 requests/minute across the rest of the API.
- **Secrets at rest** — SMTP passwords are sealed with AES-256-GCM; `.env` files, local
  databases, cookies, and deployment logs are gitignored.
- **Webhooks** — Stripe signatures are verified with a timestamp tolerance; inbound email
  webhooks use HMAC-SHA256 with a five-minute window and timing-safe comparison.
- **Headers** — Content Security Policy, HSTS in production, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, strict referrer policy, and a restrictive permissions policy.
- **Scraper boundary** — the Docker scraper binds to `127.0.0.1` only and is never exposed
  directly to the internet.
- **Data controls** — suppression list, unsubscribe flow, audit logs, admin-only routes, and
  per-user ownership checks on every object access.

Found a vulnerability? Please follow [SECURITY.md](SECURITY.md) and report it privately rather
than opening a public issue.

---

## Deployment

ClientFinder is designed to run as a single Node.js process behind a TLS-terminating reverse
proxy.

```bash
npm ci
npm run build
npm start
```

Production checklist:

1. Set `DATABASE_URL` to your pooled Postgres/Neon URL and run `deploy/backup-db.ps1` on a schedule (requires `pg_dump`).
2. Set `APP_BASE_URL` and `NEXT_PUBLIC_APP_URL` to the public HTTPS origin.
3. Set `TRUSTED_PROXY=1` when running behind Cloudflare, and forward `CF-Connecting-IP`.
4. Register the Stripe webhook at `https://<app-host>/api/webhooks/stripe`.
5. Register the email provider webhook at `https://<app-host>/api/webhooks/email`.
6. Keep the scraper on localhost; run it as a separate Docker Compose service.
7. Configure SPF, DKIM, and DMARC before sending outreach.
8. Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` for error visibility.
9. Run `npm test` and `npm run build` before every deploy.

Migrations live in `prisma/migrations`; apply them with `npx prisma migrate deploy` before starting
the app. The datasource uses `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (migrations).

---

## Roadmap

- [x] Google Maps discovery with a local Docker scraper
- [x] Explainable opportunity scoring and evidence
- [x] AI-assisted outreach with template fallback
- [x] SMTP mailbox connection with encrypted credentials
- [x] Pipeline, follow-ups, analytics, and CSV export
- [x] Stripe billing and admin audit logs
- [ ] Gmail and Outlook OAuth (SMTP is the supported path today)
- [ ] Postgres adapter and horizontal scaling guide
- [ ] Shared team workspaces and role-based access

Roadmap items are direction, not commitments. Open an issue if you want to shape one.

---

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) for the local setup,
coding standards, and pull-request checklist. By participating, you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md).

Good first issues:

- Add a Gmail/Outlook OAuth provider behind the existing `EmailAccount` model.
- Add a Postgres CI job alongside the SQLite suite.
- Improve scraper progress reporting in the Find Clients dialog.

---

## Credits

The scraping engine is **not** written in this repository. It runs the official
[`gosom/google-maps-scraper`](https://github.com/gosom/google-maps-scraper) Docker image, created
by Georgios Komninos and licensed under MIT. The wrapper kit that inspired `scripts/` and
`examples/` is credited in [CREDITS.md](CREDITS.md).

Please respect Google's Terms of Use and applicable data-protection law when scraping or
contacting businesses. Keep volume modest, verify contact data, and honor unsubscribe requests.

---

## License

Copyright © 2026 **F4Y547**. All rights reserved.

This repository is public for portfolio and evaluation purposes. No license is granted for
commercial use, redistribution, or derivative works. Contact the author for licensing.

---

<div align="center">
  <sub>Built with Next.js, Prisma, and a stubborn belief that finding clients should be the easy part.</sub>
</div>
