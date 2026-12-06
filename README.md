# LendLoop

[![CI](https://github.com/gasanovaz/lendloop/actions/workflows/ci.yml/badge.svg)](https://github.com/gasanovaz/lendloop/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-1E4D3B.svg)](LICENSE)

> **Borrow what you need. Lend what you don't.**

**Live Demo:** https://lendloop-three-delta.vercel.app · **Source:** https://github.com/gasanovaz/lendloop · **Security Policy:** [SECURITY.md](SECURITY.md)

A security-minded neighborhood tool-lending board built with **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **Clerk (Core 3 / v7)**, **Convex Cloud**, and **n8n** workflow automation (verified live on **n8n Cloud v3.4.4** and ready for **self-hosted Docker**).

---

## Live Screenshots (`https://lendloop-three-delta.vercel.app`)

### 1. Data-Minimized Public Catalog (Unauthenticated — strictly `name` & `category`)

![Unauthenticated Public Catalog](docs/screenshots/public-catalog.png)

### 2. Authenticated Workspace (`All tools` + `Trusted Lender` badges + category filters)

![Authenticated Dashboard](docs/screenshots/dashboard-browse.png)

### 3. Real-Time Loan Card & Reactive `n8n` Automation Timeline (`queued` → `sent` without reload)

![My Requests with live n8n AutomationTimeline](docs/screenshots/my-requests-timeline.png)

### 4. Incoming Requests Lifecycle (`Decline`, `Approve → On loan`, `Mark returned → Available` + Live `n8n` Write-Backs)

![Incoming requests Declined and Approved/Returned with live n8n timelines](docs/screenshots/incoming-lifecycle.png)

### 5. Server-Enforced Admin Console (Neighbors / `Trusted Lender`, All Loans, Live `n8n` Audit Log incl. Error Handler `03`)

![Admin Console with live n8n audit log](docs/screenshots/admin-console.png)

---

## Features

- **Data-minimized public page (`/`):** Unauthenticated visitors see a read-only grid of currently available tools exposing **strictly `name` and `category`** (zero owner IDs, names, emails, descriptions, or loan history leave the server), paired with a Clerk-wired `"Sign in to lend or borrow"` CTA.
- **Full authenticated workspace:**
  - **All tools:** Browse every active tool with availability status (`Available` / `On loan`), category filter pills, instant keyword search (name, description, or neighbor), lender `Trusted Lender` badge, condition label, and short description.
  - **My listings:** Create, edit, and delete your own tools via an accessible confirmation modal (with both UI disabled state and server-enforced overlap protection preventing owners from deleting a tool while an approved loan is active; removing a tool with pending requests auto-declines them and notifies borrowers via `n8n`).
  - **My requests:** Request tools for validated inclusive date ranges (`YYYY-MM-DD`, capped at 30 days, server-checked against overlapping approved loans and self-borrowing), cancel pending requests, and track statuses.
  - **Incoming requests:** Approve, decline, and mark loans as returned with atomic state transitions.
  - **Admin console:** Strictly server-enforced `admin` tab to view all neighborhood loans, remove any listing, mark/revoke **`Trusted Lender`** badges, and inspect the recent `n8n` automation audit log.
  - **Recent automation activity (bonus):** Each loan card displays its latest outbound/inbound `n8n` notification and reminder events (e.g., `"Overdue reminder sent · 1 day ago"`).
- **Bidirectional HMAC-signed `n8n` automations:**
  1. `n8n/workflows/01-loan-request-notification.json` — real-time request/status notification webhook (Convex → n8n → signed write-back).
  2. `n8n/workflows/02-overdue-loan-reminders.json` — daily `09:00 UTC` scheduled overdue reminder job (n8n → Convex `GET /api/n8n/overdue-loans` → notify → idempotent write-back `POST /api/n8n/reminder-status`).
  3. `n8n/workflows/03-automation-error-handler.json` — centralized failure handler bound to both workflows so failed runs are scrubbed, logged, alerted, and persisted in Convex `automationEvents` instead of failing silently.

---

## Architecture

```text
+-----------------------+          Clerk JWT           +------------------------------+
| Next.js App Router UI | ---------------------------> | Convex Backend               |
|  - PublicCatalog      |  (strictly name + category)  |  - Schema + Indexes          |
|  - Dashboard (RBAC)   | <--------------------------- |  - Queries/Mutations (RBAC)  |
|  - Modals + Timeline  |     real-time reactive       |  - HTTP Actions (HMAC-SHA256)|
+-----------------------+                              +------+----------------^------+
                                                              |                |
               POST /webhook/lendloop-loan-event              |                | GET /api/n8n/overdue-loans
               Signed w/ N8N_WEBHOOK_SECRET                   |                | POST /api/n8n/reminder-status
               (+ X-Idempotency-Key, retries 3x)              v                | Signed w/ CONVEX_N8N_SHARED_SECRET
                                                       +-----------------------+------+
                                                       | Self-Hosted n8n (Docker)     |
                                                       |  01 Loan Request Notify      |
                                                       |  02 Daily Overdue Reminders  |
                                                       |  03 Centralized Error Handler|
                                                       +--------------+---------------+
                                                                      |
                                                                      v
                                                       Slack / Discord / Email /
                                                       Structured Mock Log Sink
```

---

## Role-Based Access Control (Server-Enforced)

Every query and mutation resolves the caller strictly from Clerk's verified JWT (`ctx.auth.getUserIdentity()` -> `users.by_clerk_id`). Client arguments can **never** pass a spoofed `userId` or elevate `role`.

| Action | Unauthenticated | `user` (owner) | `user` (other) | `admin` | Convex Function |
| --- | :---: | :---: | :---: | :---: | --- |
| Read available tool `name` & `category` | Yes | Yes | Yes | Yes | `tools.listPublicAvailable` |
| Read catalog details & lender display name | No | Yes | Yes | Yes | `tools.listAuthenticated` |
| Create listing | No | Yes | Yes | Yes | `tools.create` |
| Edit listing | No | Yes (own) | **403** | **403** | `tools.update` |
| Remove listing | No | Yes (own, no active loan) | **403** | **Yes (any)** | `tools.remove` |
| Request to borrow | No | **403** (no self-borrow) | Yes | Yes (non-own) | `loans.requestLoan` |
| Approve / decline / mark returned | No | Yes (own tool) | **403** | **403** (non-own) | `loans.decideLoan`, `loans.markReturned` |
| Cancel pending request | No | Borrower only | **403** | Borrower only | `loans.cancelRequest` |
| View all neighborhood loans | No | **403** | **403** | **Yes** | `loans.listAllForAdmin` |
| Toggle `Trusted Lender` badge | No | **403** | **403** | **Yes** | `users.setTrustedLender` |
| View full automation audit log | No | **403** | **403** | **Yes** | `automations.listRecentForAdmin` |

Admin bootstrap is **fail-closed**: if `LENDLOOP_ADMIN_EMAILS` is empty, no account is automatically granted `admin`, and any identity with `emailVerified === false` is rejected from automatic `admin` elevation.

---

## Security & Data-Minimization Decisions

1. **Strict public projection:** `tools.listPublicAvailable` maps documents to `{ _id, name, category }` on the server; owner names, emails, notes, and descriptions are never transmitted to unauthenticated clients.
2. **Bidirectional directional HMAC-SHA256 signing:**
   - Outbound (`Convex -> n8n`) signs with `N8N_WEBHOOK_SECRET`.
   - Inbound (`n8n -> Convex`) signs with a **separate** `CONVEX_N8N_SHARED_SECRET`, allowing independent key rotation.
   - Canonical payload: `${timestampSec}.${METHOD}.${pathWithQuery}.${rawBody}`.
   - Constant-time comparison (`timingSafeEqualHex` in Web Crypto / `crypto.timingSafeEqual` in n8n).
   - Replay window: `±300s` (`X-LendLoop-Timestamp`). Requests outside the window return `401`.
   - Fail-closed: missing or `< 16`-char secrets return `503` instead of accepting unsigned traffic.
3. **Idempotent write-backs & monotonic delivery guard:** Every event carries an `X-Idempotency-Key` (`loan:${loanId}:${status}:${updatedAt}` for transitions; `overdue:${loanId}:${YYYY-MM-DD}` for daily reminders; `error:${execId}:${node}` for workflow errors). Convex checks `automationEvents.by_idempotency_key` inside an atomic mutation: already-`sent` keys return `{ duplicate: true }` without creating duplicate rows or double-incrementing `loan.reminderCount`, while previously `failed`/`queued` keys can safely upgrade to `sent` on retry. A monotonic status guard (`shouldUpdateAutomationStatus`) ensures a late/timed-out outbound HTTP response can never downgrade an already-confirmed `sent` write-back back to `failed`.
4. **Minimal webhook payloads & PII-redacted logs:** Loan notifications include **only** the single recipient actually notified (`owner` on create/cancel; `borrower` on approve/decline/return). Mock logs and audit summaries redact email addresses (`n***@example.com`), and the error handler scrubs accidental `Bearer` or `sha256=` tokens before storing failure strings.
5. **Input hygiene & security headers:** All strings strip control characters and enforce max lengths (`80` / `240` / `400`). Inbound HTTP actions cap payload size at `32 KiB`. Next.js sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`, with `poweredByHeader: false`.
6. **Zero hardcoded secrets:** `.env` / `.env.local` are gitignored; exported n8n JSON files read strictly from **`$vars.*`** (n8n Cloud) with automatic fallback to **`$env.*`** (self-hosted Docker) and are verified automatically by `npm run verify:workflows`.
7. **n8n v3 runtime compatibility (tested live on n8n Cloud v3.4.4):**
   - `If` nodes use `typeVersion: 2.2` structured boolean operators (`conditions` + `combinator`).
   - `Webhook` `rawBody` extraction reads binary `filesystem-v2` buffers via `this.helpers.getBinaryDataBuffer(0, "data")` before falling back to base64 / string payloads.
   - Request pathname parsing uses a sandbox-safe regular expression (`/^https?:\/\/[^/]+(\/[^?#]*)/i`) instead of `new URL(...)`, which is unavailable in n8n Cloud v3 sandboxed Code nodes. This also seamlessly handles UUID webhook paths assigned on import (`POST /webhook/<uuid>`).
- **Dual crypto helper** prefers Node `crypto` (`createHmac` / `timingSafeEqual`) with a Web Crypto (`crypto.subtle`) + constant-time XOR fallback.

### Mapping to Regulated / Healthcare Contexts (HIPAA-Aligned)

The same architectural controls translate directly to clinical, healthcare, or training applications handling PHI/PII (full matrix + `npm audit` notes in [SECURITY.md](SECURITY.md)):
- **Minimum Necessary:** strict server-side projection on public queries and single-recipient webhook payloads.
- **Verified Least-Privilege Access:** JWT-derived caller identity, fail-closed `admin` bootstrap rejecting unverified emails, and server-enforced RBAC preventing IDOR.
- **Tamper-Evident, PII-Redacted Auditability:** masked email hints (`m***@example.com`), zero raw emails in Admin tables, token scrubbing in Workflow `03`, and directional HMAC keys for independent rotation.

---

## Verified Live Automation Runs (`n8n Cloud` ↔ `Convex Cloud`)

| Verification Check | Expected | Verified Result |
| --- | --- | --- |
| `GET /api/health` | `200` | `200 {"ok":true,"service":"lendloop-convex"}` |
| Unauthenticated `tools:listPublicAvailable` | Strictly `{ _id, category, name }` | `4` available tools, zero owner PII |
| Unauthenticated `loans:listAllForAdmin` | Reject | `UNAUTHENTICATED` error |
| Unsigned `GET /api/n8n/overdue-loans` | `401` | `401` rejected |
| Unsigned / tampered / replayed (`-400s`) `POST` to Workflow `01` | `401` | `401` rejected |
| Live UI borrow request (`DeWalt 20V Cordless Hammer Drill`) | `queued` → `sent` live without reload | Verified on `https://lendloop-three-delta.vercel.app` (`0` console errors) |
| Live UI `Incoming` lifecycle (`Decline`, `Approve`, `Mark returned`) | Atomic tool status (`Available → On loan → Available`) + 3 signed `n8n` webhooks | Verified (`request_declined`, `request_approved`, `loan_returned` all `sent`, `0` errors) |
| Live UI `Cancel request` + monotonic guard | `request_created` & `request_cancelled` keep `n8n` write-back summary | Verified (`Fiskars` cancelled; `delivered` summaries preserved without overwrite) |
| Search bar, accessible `ConfirmDeleteModal` & Mobile (`390×844`) | Instant search + empty reset + `Cancel`/`Escape` modal + `0` horizontal overflow | Verified across all 5 tabs (`390/390px`, `0` console & HTTP `>= 400` errors) |
| Automated unit tests & GitHub Actions CI | All 5 checks green on push to `main` | **`15/15 PASS`** (`75.3ms`) · CI green (`47s`) · Vercel Ready (`41s`) |
| Workflow `01` (`Loan Request Notification`) live run | `200` + signed write-back | `200 {"ok":true,"executionId":"21"}` (`2.074s`) |
| Repeat write-back (`POST /api/n8n/reminder-status`, same `idempotencyKey`) | `duplicate: true` | `200 {"ok":true,"duplicate":true,"status":"sent"}` |
| Workflow `02` (`Overdue Loan Reminders`) live run | Fetch overdue → notify → write back | Green in `2.76s`; subsequent `overdue-loans` count drops `1 → 0` |
| Workflow `03` (`Automation Error Handler`) live capture | Scrub, sign & record failures in Convex | Verified (`error:19:Write Status Back to Convex` surfaced in Admin audit log) |
| Live Admin console (`Trusted Lender` toggle + PII check) | Toggle persists; zero raw user emails | Verified (`Omar K.` toggled on/off; `0` plain-text emails rendered) |

### Workflow `01` — Real-Time Loan Request Notification (Live Execution `ID#21`)

![Live n8n Workflow 01 green execution](docs/screenshots/n8n-notification-live.png)

### Workflow `02` — Daily Overdue Loan Reminders (Live Execution)

![Live n8n Workflow 02 green execution](docs/screenshots/n8n-overdue-live.png)

---

## Local Setup

- **Clerk Core 3 note:** Uses `@clerk/nextjs` v7 (`^7.12.2`), matching current Clerk instances and integrating cleanly with `convex` (`ConvexProviderWithClerk`).

### Prerequisites
- **Node.js** `>= 20.18` (tested on Node 24)
- **Docker** + Docker Compose (for self-hosted `n8n`)
- Free **Clerk** account (https://dashboard.clerk.com)
- Free **Convex** account (https://dashboard.convex.dev)

### 1. Install dependencies & configure environment

```bash
npm install
cp .env.example .env.local
cp .env.example .env
```

Generate three distinct random secrets (`openssl rand -hex 32` for each):
- `N8N_ENCRYPTION_KEY`
- `N8N_WEBHOOK_SECRET` (Convex -> n8n)
- `CONVEX_N8N_SHARED_SECRET` (n8n -> Convex)

### 2. Configure Clerk + JWT template for Convex

1. In the Clerk Dashboard, create an application and copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` into `.env.local`.
2. Go to **JWT Templates -> New template -> Convex** (keep the exact name `convex`).
3. Copy the **Issuer URL** (`https://<your-instance>.clerk.accounts.dev`).

### 3. Initialize Convex & set server env vars

```bash
npx convex dev
```

In a second terminal, push Convex's server-side environment variables:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://<your-instance>.clerk.accounts.dev"
npx convex env set N8N_LOAN_EVENT_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-loan-event"
npx convex env set N8N_WEBHOOK_SECRET "<same-value-as-in-.env>"
npx convex env set CONVEX_N8N_SHARED_SECRET "<same-value-as-in-.env>"
npx convex env set LENDLOOP_ADMIN_EMAILS "your-admin-email@example.com"
```

*(Note: When running Convex Cloud against a local Docker n8n instance, expose port `5678` through a dev tunnel such as `cloudflared` or `ngrok` and put that HTTPS URL in `N8N_LOAN_EVENT_WEBHOOK_URL`.)*

Optional sample data (includes one overdue approved loan to test Workflow `02` immediately):

```bash
npx convex run seed:seedSampleData
```

### 4. Start n8n (Self-Hosted Docker **or** n8n Cloud)

#### Option A — Self-hosted Docker Compose

```bash
docker compose up -d
```

1. Open http://localhost:5678 and finish creating the local n8n owner account.
2. Import all three workflow JSON files from `n8n/workflows/` (also mounted read-only at `/home/node/workflows` inside the container):
   - `03-automation-error-handler.json` *(import and **publish** first so it can be attached as an Error Workflow!)*
   - `01-loan-request-notification.json` *(confirm Settings -> Error Workflow points to `03 Automation Error Handler`)*
   - `02-overdue-loan-reminders.json` *(confirm Settings -> Error Workflow points to `03 Automation Error Handler`)*
3. Activate/publish workflows `01` and `02`.
4. Leave `NOTIFY_WEBHOOK_URL` blank to inspect structured JSON mock logs (`docker compose logs -f n8n`), or set a Slack/Discord webhook URL in `.env` and restart n8n.

#### Option B — n8n Cloud (24/7 HTTPS, no tunnel required)

1. Go to **Overview -> Variables** and create 3 global variables:
   - `CONVEX_SITE_URL` (`https://<your-deployment>.convex.site`)
   - `N8N_WEBHOOK_SECRET` *(must match Convex env)*
   - `CONVEX_N8N_SHARED_SECRET` *(must match Convex env)*
2. Import and publish `03` first, then import `01` and `02`, link `03` under **Settings -> Error Workflow**, and publish both.
3. Copy the **Production Webhook URL** assigned to `01` (n8n Cloud generates a UUID path on import) and set `N8N_LOAN_EVENT_WEBHOOK_URL` in Convex (`npx convex env set ...`). The workflow's HMAC verifier extracts the active pathname automatically.

### 5. Run Next.js locally

```bash
npm run dev
```

Open http://localhost:3000.

> **Offline UI preview:** Even before linking Clerk/Convex keys, you can set `NEXT_PUBLIC_ENABLE_LOCAL_PREVIEW=true` in `.env.local` to preview the public catalog layout locally.

---

## Verification & Testing

```bash
npm run typecheck         # Strict TypeScript check across src/, convex/, tests/
npm test                  # Node native unit tests (HMAC, replay, RBAC, dates, state machine)
npm run verify:workflows  # Validates n8n JSON structure, connections, retries & zero secrets
npm run lint              # ESLint (Next.js core-web-vitals + TypeScript)
npm run build             # Production Next.js build
```

You can also fire signed smoke requests manually with `scripts/simulate-signed-webhook.mjs`:

```bash
N8N_WEBHOOK_SECRET="<hex>" node scripts/simulate-signed-webhook.mjs loan-event http://localhost:5678/webhook/lendloop-loan-event
CONVEX_N8N_SHARED_SECRET="<hex>" node scripts/simulate-signed-webhook.mjs overdue https://<your-deployment>.convex.site/api/n8n/overdue-loans
```

---

## What I Would Change to Run This in Production

1. **Key management & secret rotation:** Store HMAC secrets and n8n encryption keys in a managed secret manager (AWS Secrets Manager / KMS) with dual-key overlap windows (`current` + `previous` secret) so keys rotate with zero downtime.
2. **Hardened n8n deployment:** Replace SQLite inside `n8n_data` with managed PostgreSQL + Redis queue mode (separate webhook receivers and worker replicas), terminate TLS behind an ingress/reverse proxy, restrict `n8n` UI access behind SSO/VPN, disable `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` in favor of scoped n8n Credentials, and enable `N8N_SECURE_COOKIE=true`.
3. **True replay nonce store & rate limiting:** Pair the `±5m` timestamp window with a short-TTL nonce/signature cache (preventing exact replay *within* the 5-minute window) and per-IP/per-user rate limits on both HTTP endpoints and Clerk-authenticated mutations (e.g. max borrow requests per hour).
4. **Dead-letter queue (DLQ) & replay UI:** Add an admin "Retry failed event" action backed by exponential backoff scheduler jobs (minutes/hours, not only milliseconds) so extended n8n outages recover cleanly without losing reminders.
5. **Email deliverability & user notification preferences:** Replace the webhook/mock sink with a verified transactional email provider (Postmark / SES / Resend) with SPF/DKIM/DMARC, unsubscribe/quiet-hour controls, and per-user timezone-aware reminder scheduling.
6. **Observability & compliance:** Ship structured logs to Datadog / OpenTelemetry, add Sentry for Next.js + Convex errors, define automated retention/deletion jobs for closed loans & `automationEvents`, expose an audit trail for every admin action (`setTrustedLender`, admin listing removal), and add a strict nonce-based Content-Security-Policy header.
7. **End-to-end automated tests:** Add Playwright E2E tests against an ephemeral Convex deployment covering two distinct non-admin users attempting cross-tenant mutations (expecting `FORBIDDEN`), plus a `convex-test` suite exercising real DB transactions.

---

## Repository Layout

```text
lendloop/
├── .github/workflows/ci.yml # Automated CI (typecheck, 15 unit tests, workflows, lint, build)
├── convex/
│   ├── _generated/          # Committed Convex types (regenerated by `npx convex dev`)
│   ├── lib/
│   │   ├── auth.ts          # Fail-closed JWT identity & RBAC helpers
│   │   ├── domain.ts        # Pure validation, date overlaps, RBAC predicates, idempotency keys
│   │   └── security.ts      # Web Crypto HMAC-SHA256 signing & constant-time verification
│   ├── auth.config.ts       # Clerk JWT provider configuration
│   ├── automations.ts       # Minimal payloads, overdue query, idempotent write-back
│   ├── http.ts              # Signed HTTP actions (/api/n8n/overdue-loans, /api/n8n/reminder-status)
│   ├── loans.ts             # Borrow lifecycle & scheduled webhook triggers
│   ├── schema.ts            # Users, tools, loans, automationEvents tables & indexes
│   ├── seed.ts              # Internal-only local sample data seeder
│   ├── tools.ts             # Public minimized query + authenticated CRUD with RBAC
│   ├── users.ts             # JWT profile sync + admin Trusted Lender toggle
│   └── webhooks.ts          # Outbound HMAC-signed webhook action with retries
├── n8n/workflows/
│   ├── 01-loan-request-notification.json
│   ├── 02-overdue-loan-reminders.json
│   └── 03-automation-error-handler.json
├── scripts/
│   ├── simulate-signed-webhook.mjs
│   └── verify-workflows.mjs
├── src/
│   ├── app/                 # Next.js App Router pages, layout, global theme, Clerk routes
│   ├── components/          # PublicCatalog, Dashboard, Modals, ConfirmDeleteModal, AutomationTimeline
│   ├── lib/                 # Display maps, env guards, formatting helpers
│   └── middleware.ts        # Clerk route protection with graceful unconfigured fallback
├── tests/
│   └── security-and-domain.test.ts
├── docker-compose.yml       # Hardened self-hosted n8n (127.0.0.1 bind, no-new-privileges, healthcheck)
├── .env.example             # Complete environment template (zero real secrets)
├── LICENSE                  # MIT license
├── SECURITY.md              # Defense-in-depth & healthcare/HIPAA control matrix + audit notes
└── README.md
```
