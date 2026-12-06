export const TOOL_CATEGORIES = [
  "power_tools",
  "garden",
  "kitchen",
  "camping",
  "hand_tools",
  "automotive",
  "electronics",
  "other",
] as const;

export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CONDITIONS = ["like_new", "good", "fair"] as const;
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const TOOL_STATUSES = ["available", "loaned", "archived"] as const;
export type ToolStatus = (typeof TOOL_STATUSES)[number];

export const LOAN_STATUSES = [
  "requested",
  "approved",
  "declined",
  "returned",
  "cancelled",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export type UserRole = "user" | "admin";

export const MAX_LOAN_DAYS = 30;
export const MAX_TOOL_NAME_LEN = 80;
export const MAX_TOOL_DESC_LEN = 400;
export const MAX_LOAN_NOTE_LEN = 240;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates a strict calendar date string (YYYY-MM-DD) including month/day overflow. */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parts = value.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/** Returns today's date in UTC as YYYY-MM-DD. */
export function todayIsoUtc(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Inclusive calendar days between two valid YYYY-MM-DD strings. */
export function diffDaysInclusive(startDate: string, endDate: string): number {
  const s = Date.parse(`${startDate}T00:00:00.000Z`);
  const e = Date.parse(`${endDate}T00:00:00.000Z`);
  return Math.round((e - s) / 86_400_000) + 1;
}

/** Validates borrow date range against calendar validity, past dates, ordering, and max duration. */
export function validateLoanDateRange(
  startDate: string,
  endDate: string,
  today: string = todayIsoUtc()
): { ok: true; days: number } | { ok: false; error: string } {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return { ok: false, error: "Dates must use valid YYYY-MM-DD calendar format." };
  }
  if (startDate < today) {
    return { ok: false, error: "Start date cannot be in the past." };
  }
  if (endDate < startDate) {
    return { ok: false, error: "End date must be on or after the start date." };
  }
  const days = diffDaysInclusive(startDate, endDate);
  if (days > MAX_LOAN_DAYS) {
    return {
      ok: false,
      error: `Loans are capped at ${MAX_LOAN_DAYS} days to keep tools rotating.`,
    };
  }
  return { ok: true, days };
}

/** Returns true when two inclusive YYYY-MM-DD date intervals overlap. */
export function datesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Strips control characters and normalizes whitespace. */
export function cleanText(input: string, maxLength: number): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Pure RBAC authorization predicates shared by Convex handlers and unit tests. */
export function canEditTool(actor: { id: string; role: UserRole }, ownerId: string): boolean {
  return actor.id === ownerId;
}

export function canDeleteTool(actor: { id: string; role: UserRole }, ownerId: string): boolean {
  return actor.role === "admin" || actor.id === ownerId;
}

export function canDecideLoan(actor: { id: string }, loanOwnerId: string): boolean {
  return actor.id === loanOwnerId;
}

export function canCancelLoan(actor: { id: string }, borrowerId: string): boolean {
  return actor.id === borrowerId;
}

export function canViewAllLoans(actor: { role: UserRole }): boolean {
  return actor.role === "admin";
}

export function canMarkTrustedLender(actor: { role: UserRole }): boolean {
  return actor.role === "admin";
}

export function isLoanOverdue(
  loan: { status: LoanStatus; endDate: string },
  today: string = todayIsoUtc()
): boolean {
  return loan.status === "approved" && loan.endDate < today;
}

/** Computes a deterministic per-loan, per-day idempotency key for overdue reminders. */
export function overdueReminderKey(loanId: string, utcDate: string): string {
  return `overdue:${loanId}:${utcDate}`;
}

/** Computes a deterministic outbound notification idempotency key. */
export function loanTransitionKey(
  loanId: string,
  status: LoanStatus,
  updatedAt: number
): string {
  return `loan:${loanId}:${status}:${updatedAt}`;
}

/** Allowed state transitions for a loan lifecycle. */
export function canTransitionLoan(from: LoanStatus, to: LoanStatus): boolean {
  switch (from) {
    case "requested":
      return to === "approved" || to === "declined" || to === "cancelled";
    case "approved":
      return to === "returned";
    case "declined":
    case "returned":
    case "cancelled":
      return false;
  }
}

/** Redacts email addresses for UI/logs while keeping a tiny human hint (e.g. `t***@gmail.com`). */
export function redactEmailForLog(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "redacted";
  return `${local.slice(0, 1)}***@${domain}`;
}

export type AutomationDeliveryStatus = "queued" | "sent" | "failed" | "skipped";

/**
 * Monotonic delivery status guard: once an event reaches `sent` (for example via
 * an inbound n8n write-back), a late or timed-out outbound callback must never
 * overwrite or downgrade it back to `failed` / `queued` / stale summary.
 */
export function shouldUpdateAutomationStatus(
  current: AutomationDeliveryStatus,
  next: AutomationDeliveryStatus
): boolean {
  if (current === "sent") {
    return false;
  }
  return current !== next || next === "failed" || next === "skipped";
}

/**
 * Fail-closed role bootstrap predicate shared by Convex provisioning and unit tests.
 * Explicitly rejects automatic `admin` elevation when `emailVerified === false`.
 */
export function resolveBootstrapRole(params: {
  email: string;
  emailVerified?: boolean;
  allowlist: ReadonlySet<string>;
  claimRole?: unknown;
}): UserRole {
  const normalized = params.email.trim().toLowerCase();
  if (
    normalized &&
    params.emailVerified !== false &&
    params.allowlist.has(normalized)
  ) {
    return "admin";
  }
  if (params.claimRole === "admin" && params.emailVerified !== false) {
    return "admin";
  }
  return "user";
}
