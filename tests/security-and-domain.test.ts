import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelLoan,
  canDecideLoan,
  canDeleteTool,
  canEditTool,
  canMarkTrustedLender,
  canTransitionLoan,
  canViewAllLoans,
  cleanText,
  datesOverlap,
  isLoanOverdue,
  isValidIsoDate,
  loanTransitionKey,
  overdueReminderKey,
  redactEmailForLog,
  resolveBootstrapRole,
  shouldUpdateAutomationStatus,
  validateLoanDateRange,
} from "../convex/lib/domain.ts";
import {
  buildCanonicalPayload,
  signHmacSha256,
  timingSafeEqualHex,
  verifySignedRequest,
} from "../convex/lib/security.ts";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("HMAC-SHA256 accepts a validly signed POST payload within replay window", async () => {
  const nowSec = 1_796_550_000;
  const rawBody = JSON.stringify({ loanId: "loan_123", status: "sent" });
  const canonical = buildCanonicalPayload({
    timestampSec: String(nowSec - 30),
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody,
  });
  const sig = await signHmacSha256(TEST_SECRET, canonical);

  const res = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody,
    signatureHeader: sig,
    timestampHeader: String(nowSec - 30),
    nowSec,
  });
  assert.equal(res.ok, true);
});

test("HMAC-SHA256 rejects tampered body, wrong path, or wrong method", async () => {
  const nowSec = 1_796_550_000;
  const body = JSON.stringify({ loanId: "loan_123", status: "sent" });
  const canonical = buildCanonicalPayload({
    timestampSec: String(nowSec),
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody: body,
  });
  const sig = await signHmacSha256(TEST_SECRET, canonical);

  const tampered = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody: JSON.stringify({ loanId: "loan_999", status: "sent" }),
    signatureHeader: sig,
    timestampHeader: String(nowSec),
    nowSec,
  });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.status, 401);

  const wrongPath = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "POST",
    path: "/api/n8n/other",
    rawBody: body,
    signatureHeader: sig,
    timestampHeader: String(nowSec),
    nowSec,
  });
  assert.equal(wrongPath.ok, false);
  assert.equal(wrongPath.status, 401);

  const wrongMethod = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/reminder-status",
    rawBody: body,
    signatureHeader: sig,
    timestampHeader: String(nowSec),
    nowSec,
  });
  assert.equal(wrongMethod.ok, false);
  assert.equal(wrongMethod.status, 401);
});

test("HMAC-SHA256 rejects replayed timestamps outside ±5 minute window", async () => {
  const nowSec = 1_796_550_000;
  const staleTs = String(nowSec - 301);
  const canonical = buildCanonicalPayload({
    timestampSec: staleTs,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
  });
  const sig = await signHmacSha256(TEST_SECRET, canonical);

  const res = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: sig,
    timestampHeader: staleTs,
    nowSec,
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 401);
});

test("HMAC-SHA256 fails closed with 503 when secret is unconfigured or weak", async () => {
  const res = await verifySignedRequest({
    secret: undefined,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: "sha256=" + "a".repeat(64),
    timestampHeader: "1796550000",
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 503);

  const shortSecret = await verifySignedRequest({
    secret: "too-short",
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: "sha256=" + "a".repeat(64),
    timestampHeader: "1796550000",
  });
  assert.equal(shortSecret.ok, false);
  assert.equal(shortSecret.status, 503);
});

test("timingSafeEqualHex returns false on empty, mismatched length, or differing byte", () => {
  assert.equal(timingSafeEqualHex("", ""), false);
  assert.equal(timingSafeEqualHex("abc", "abcd"), false);
  assert.equal(timingSafeEqualHex("sha256=deadbeef", "sha256=deadbeee"), false);
  assert.equal(timingSafeEqualHex("sha256=deadbeef", "sha256=deadbeef"), true);
});

test("RBAC matrix strictly separates admin and regular user capabilities", () => {
  const alice = { id: "u_alice", role: "user" as const };
  const bob = { id: "u_bob", role: "user" as const };
  const admin = { id: "u_admin", role: "admin" as const };

  assert.equal(canEditTool(alice, "u_alice"), true);
  assert.equal(canEditTool(bob, "u_alice"), false);
  assert.equal(canEditTool(admin, "u_alice"), false);

  assert.equal(canDeleteTool(alice, "u_alice"), true);
  assert.equal(canDeleteTool(bob, "u_alice"), false);
  assert.equal(canDeleteTool(admin, "u_alice"), true);

  assert.equal(canDecideLoan(alice, "u_alice"), true);
  assert.equal(canDecideLoan(bob, "u_alice"), false);
  assert.equal(canCancelLoan(bob, "u_bob"), true);
  assert.equal(canCancelLoan(alice, "u_bob"), false);

  assert.equal(canViewAllLoans(alice), false);
  assert.equal(canViewAllLoans(admin), true);
  assert.equal(canMarkTrustedLender(alice), false);
  assert.equal(canMarkTrustedLender(admin), true);
});

test("Calendar date validation catches invalid dates, past dates, and >30-day loans", () => {
  assert.equal(isValidIsoDate("2026-12-06"), true);
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-02-30"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("12/06/2026"), false);

  const today = "2026-12-06";
  assert.equal(validateLoanDateRange("2026-12-05", "2026-12-07", today).ok, false);
  assert.equal(validateLoanDateRange("2026-12-10", "2026-12-08", today).ok, false);
  assert.equal(validateLoanDateRange("2026-12-06", "2027-01-10", today).ok, false);

  const valid = validateLoanDateRange("2026-12-06", "2026-12-08", today);
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.days, 3);
});

test("Date overlaps, overdue detection, state transitions, and idempotency keys", () => {
  assert.equal(datesOverlap("2026-12-10", "2026-12-12", "2026-12-12", "2026-12-15"), true);
  assert.equal(datesOverlap("2026-12-10", "2026-12-12", "2026-12-13", "2026-12-15"), false);

  assert.equal(isLoanOverdue({ status: "approved", endDate: "2026-12-05" }, "2026-12-06"), true);
  assert.equal(isLoanOverdue({ status: "approved", endDate: "2026-12-06" }, "2026-12-06"), false);
  assert.equal(isLoanOverdue({ status: "returned", endDate: "2026-12-01" }, "2026-12-06"), false);

  assert.equal(canTransitionLoan("requested", "approved"), true);
  assert.equal(canTransitionLoan("requested", "declined"), true);
  assert.equal(canTransitionLoan("requested", "cancelled"), true);
  assert.equal(canTransitionLoan("requested", "returned"), false);
  assert.equal(canTransitionLoan("approved", "returned"), true);
  assert.equal(canTransitionLoan("approved", "declined"), false);
  assert.equal(canTransitionLoan("returned", "approved"), false);

  assert.equal(overdueReminderKey("ln_1", "2026-12-06"), "overdue:ln_1:2026-12-06");
  assert.equal(loanTransitionKey("ln_1", "approved", 12345), "loan:ln_1:approved:12345");
});

test("Sanitization and email redaction protect logs from control chars and PII leaks", () => {
  assert.equal(cleanText("  DeWalt\u0000  Drill\t20V  ", 50), "DeWalt Drill 20V");
  assert.equal(cleanText("a".repeat(20), 8), "aaaaaaaa");
  assert.equal(redactEmailForLog("neighbor@example.com"), "n***@example.com");
  assert.equal(redactEmailForLog("invalid"), "redacted");
});

test("Monotonic automation status guard prevents overwriting settled sent events", () => {
  assert.equal(shouldUpdateAutomationStatus("queued", "sent"), true);
  assert.equal(shouldUpdateAutomationStatus("queued", "failed"), true);
  assert.equal(shouldUpdateAutomationStatus("failed", "sent"), true);
  assert.equal(shouldUpdateAutomationStatus("failed", "failed"), true);
  assert.equal(shouldUpdateAutomationStatus("sent", "failed"), false);
  assert.equal(shouldUpdateAutomationStatus("sent", "queued"), false);
  assert.equal(shouldUpdateAutomationStatus("sent", "sent"), false);
  assert.equal(shouldUpdateAutomationStatus("sent", "skipped"), false);
});

test("Fail-closed admin bootstrap rejects empty allowlist and unverified emails", () => {
  const empty = new Set<string>();
  const allowed = new Set<string>(["admin@example.com"]);

  assert.equal(
    resolveBootstrapRole({ email: "admin@example.com", emailVerified: true, allowlist: empty }),
    "user"
  );
  assert.equal(
    resolveBootstrapRole({ email: "ADMIN@Example.com ", emailVerified: true, allowlist: allowed }),
    "admin"
  );
  assert.equal(
    resolveBootstrapRole({ email: "admin@example.com", emailVerified: undefined, allowlist: allowed }),
    "admin"
  );
  assert.equal(
    resolveBootstrapRole({ email: "admin@example.com", emailVerified: false, allowlist: allowed }),
    "user"
  );
  assert.equal(
    resolveBootstrapRole({
      email: "user@example.com",
      emailVerified: false,
      allowlist: empty,
      claimRole: "admin",
    }),
    "user"
  );
  assert.equal(
    resolveBootstrapRole({
      email: "user@example.com",
      emailVerified: true,
      allowlist: empty,
      claimRole: "admin",
    }),
    "admin"
  );
});

test("HMAC-SHA256 rejects future timestamps outside ±5 minute skew window", async () => {
  const nowSec = 1_796_550_000;
  const futureTs = String(nowSec + 301);
  const canonical = buildCanonicalPayload({
    timestampSec: futureTs,
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody: "{}",
  });
  const sig = await signHmacSha256(TEST_SECRET, canonical);
  const res = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "POST",
    path: "/api/n8n/reminder-status",
    rawBody: "{}",
    signatureHeader: sig,
    timestampHeader: futureTs,
    nowSec,
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 401);
});

test("HMAC-SHA256 binds query string parameters on GET requests", async () => {
  const nowSec = 1_796_550_000;
  const ts = String(nowSec);
  const signedPath = "/api/n8n/overdue-loans?asOf=2026-12-06";
  const sig = await signHmacSha256(
    TEST_SECRET,
    buildCanonicalPayload({ timestampSec: ts, method: "GET", path: signedPath, rawBody: "" })
  );

  const ok = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: signedPath,
    rawBody: "",
    signatureHeader: `  ${sig.toUpperCase()}  `,
    timestampHeader: ` ${ts} `,
    nowSec,
  });
  assert.equal(ok.ok, true);

  const alteredQuery = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/overdue-loans?asOf=2026-12-07",
    rawBody: "",
    signatureHeader: sig,
    timestampHeader: ts,
    nowSec,
  });
  assert.equal(alteredQuery.ok, false);
  assert.equal(alteredQuery.status, 401);
});

test("HMAC-SHA256 rejects missing or malformed signature and timestamp headers", async () => {
  const missing = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: null,
    timestampHeader: null,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 401);

  const badSig = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: "md5=deadbeef",
    timestampHeader: "1796550000",
    nowSec: 1_796_550_000,
  });
  assert.equal(badSig.ok, false);
  assert.equal(badSig.status, 401);

  const badTs = await verifySignedRequest({
    secret: TEST_SECRET,
    method: "GET",
    path: "/api/n8n/overdue-loans",
    rawBody: "",
    signatureHeader: "sha256=" + "a".repeat(64),
    timestampHeader: "not-a-timestamp",
    nowSec: 1_796_550_000,
  });
  assert.equal(badTs.ok, false);
  assert.equal(badTs.status, 401);
});

test("Terminal loan states reject all further transitions", () => {
  for (const terminal of ["declined", "returned", "cancelled"] as const) {
    for (const next of ["requested", "approved", "declined", "returned", "cancelled"] as const) {
      assert.equal(canTransitionLoan(terminal, next), false);
    }
  }
});
