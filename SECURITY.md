# Security & Privacy Policy (`LendLoop`)

This repository implements defense-in-depth controls modeled after regulated environments (including healthcare / HIPAA-aligned software where data minimization, least privilege, and tamper-evident auditability are mandatory).

## Implemented Controls

| Security Domain | LendLoop Control | Equivalent Regulated / Healthcare Principle |
| --- | --- | --- |
| **Data Minimization** | `tools.listPublicAvailable` projects strictly `{ _id, name, category }` on the server; zero owner IDs, names, emails, or descriptions cross the wire unauthenticated. Outbound `n8n` payloads carry **only** the single recipient being notified. | HIPAA *Minimum Necessary* standard — never expose PHI/PII on public or over-broad endpoints. |
| **Authentication & Fail-Closed Admin Bootstrap** | All queries/mutations resolve the caller strictly from Clerk's verified JWT (`ctx.auth.getUserIdentity()`). `LENDLOOP_ADMIN_EMAILS` defaults to zero admins when unset and rejects automatic `admin` elevation when `emailVerified === false`. | Zero trust in client-supplied IDs/roles; verified identity before privileged elevation. |
| **Server-Enforced RBAC** | Owner vs non-owner vs `admin` checks run inside every Convex query and mutation (`requireUser`, `requireAdmin`, pure predicates in `convex/lib/domain.ts`). | Technical access control preventing horizontal (IDOR) and vertical privilege escalation. |
| **Service-to-Service Auth** | Bidirectional `HMAC-SHA256` with **separate directional keys** (`N8N_WEBHOOK_SECRET` outbound vs `CONVEX_N8N_SHARED_SECRET` inbound), canonical `${ts}.${METHOD}.${pathWithQuery}.${rawBody}`, constant-time compare, `±300s` replay window, and fail-closed `503` when unconfigured. | Independent key rotation and cryptographic authenticity between backend and external automation runners. |
| **Idempotency & Race Safety** | Deterministic `X-Idempotency-Key` checked atomically via `automationEvents.by_idempotency_key`; monotonic status guard prevents a late HTTP timeout from downgrading an already-settled `sent` write-back to `failed`. | Exactly-once patient/neighbor notification semantics without duplicate reminders. |
| **PII-Redacted Audit Logs & Error Handling** | User emails are redacted (`m***@example.com`) in logs and omitted entirely from Admin UI tables. Workflow `03` catches failures from `01` & `02`, strips accidental `Bearer` / `sha256=` tokens, and writes failures back to Convex. | Audit logs that preserve accountability without becoming a secondary PII/PHI leak vector. |
| **HTTP & Container Hardening** | `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`, `32 KiB` inbound payload limit, `127.0.0.1` Docker bind, `no-new-privileges:true`. | Reduced attack surface across browser, API, and self-hosted automation layers. |

## Known Build-Time Advisory Note (`npm audit`)

- Unused `zod` dependency has been removed (`0` imports) and transitive `ws` updated via `npm audit fix`.
- `next@15.5.x` bundles `postcss@<=8.5.22` as an internal **build-time-only** CSS compiler (`npm audit` flags it unless upgrading across the major boundary to `next@16.x`). Because `postcss` executes strictly during build on repository-owned static CSS — never on user-supplied input at runtime — this repository intentionally stays on stable `Next.js 15.5.x` for this submission. In a long-lived production service, schedule the `Next.js 16` major upgrade as a dedicated milestone once middleware/ESLint migrations are validated.

## Reporting a Vulnerability

Please report security issues privately to `taleh.gasanov.az@gmail.com` rather than opening a public GitHub issue.
