import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireAdmin, requireUser } from "./lib/auth";
import {
  canCancelLoan,
  canDecideLoan,
  canTransitionLoan,
  canViewAllLoans,
  cleanText,
  datesOverlap,
  isLoanOverdue,
  loanTransitionKey,
  MAX_LOAN_NOTE_LEN,
  todayIsoUtc,
  validateLoanDateRange,
} from "./lib/domain";

async function hydrateLoans(ctx: QueryCtx, loans: Doc<"loans">[]) {
  const today = todayIsoUtc();
  const toolCache = new Map<string, Doc<"tools"> | null>();
  const userCache = new Map<string, Doc<"users"> | null>();

  const hydrated = [];
  for (const loan of loans.sort((a, b) => b.createdAt - a.createdAt)) {
    let tool = toolCache.get(loan.toolId);
    if (tool === undefined) {
      tool = await ctx.db.get(loan.toolId);
      toolCache.set(loan.toolId, tool);
    }

    let owner = userCache.get(loan.ownerId);
    if (owner === undefined) {
      owner = await ctx.db.get(loan.ownerId);
      userCache.set(loan.ownerId, owner);
    }

    let borrower = userCache.get(loan.borrowerId);
    if (borrower === undefined) {
      borrower = await ctx.db.get(loan.borrowerId);
      userCache.set(loan.borrowerId, borrower);
    }

    // Bonus requirement: recent automation activity per loan
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect();

    const recentAutomation = events
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 3)
      .map((ev) => ({
        _id: ev._id,
        eventType: ev.eventType,
        status: ev.status,
        channel: ev.channel,
        summary: ev.summary,
        updatedAt: ev.updatedAt,
      }));

    hydrated.push({
      _id: loan._id,
      toolId: loan.toolId,
      toolName: tool?.name ?? "Removed tool",
      toolCategory: tool?.category ?? "other",
      ownerId: loan.ownerId,
      ownerDisplayName: owner?.displayName ?? "Neighbor",
      ownerIsTrusted: owner?.isTrustedLender ?? false,
      borrowerId: loan.borrowerId,
      borrowerDisplayName: borrower?.displayName ?? "Neighbor",
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: loan.status,
      isOverdue: isLoanOverdue(loan, today),
      note: loan.note ?? "",
      reminderCount: loan.reminderCount,
      lastReminderDate: loan.lastReminderDate,
      lastReminderStatus: loan.lastReminderStatus,
      recentAutomation,
      createdAt: loan.createdAt,
      updatedAt: loan.updatedAt,
    });
  }

  return hydrated;
}

/** Outgoing requests created by the signed-in borrower ("My requests"). */
export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", actor._id))
      .collect();
    return await hydrateLoans(ctx, rows);
  },
});

/** Incoming requests for tools owned by the signed-in lender ("Incoming requests"). */
export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", actor._id))
      .collect();
    return await hydrateLoans(ctx, rows);
  },
});

/** Admin-only view of all loans across the neighborhood. */
export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireAdmin(ctx);
    if (!canViewAllLoans({ role: actor.role })) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Admin role required." });
    }
    const rows = await ctx.db.query("loans").collect();
    return await hydrateLoans(ctx, rows);
  },
});

/**
 * Request to borrow another neighbor's tool for an inclusive YYYY-MM-DD range.
 * Validates self-borrowing, calendar dates, max duration, and overlaps with approved loans.
 * Schedules an HMAC-signed webhook event to n8n asynchronously via `ctx.scheduler`.
 */
export const requestLoan = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.status === "archived") {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }

    if (tool.ownerId === borrower._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You cannot request to borrow your own tool.",
      });
    }

    const range = validateLoanDateRange(args.startDate, args.endDate);
    if (!range.ok) {
      throw new ConvexError({ code: "VALIDATION_ERROR", message: range.error });
    }

    // Reject overlapping approved loans
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "approved")
      )
      .collect();

    for (const existing of approvedLoans) {
      if (datesOverlap(args.startDate, args.endDate, existing.startDate, existing.endDate)) {
        throw new ConvexError({
          code: "CONFLICT",
          message: `This tool is already reserved from ${existing.startDate} to ${existing.endDate}.`,
        });
      }
    }

    // Prevent duplicate pending requests from the same borrower on overlapping dates
    const myPending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "requested")
      )
      .collect();

    if (
      myPending.some(
        (l) =>
          l.borrowerId === borrower._id &&
          datesOverlap(args.startDate, args.endDate, l.startDate, l.endDate)
      )
    ) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "You already have a pending request covering these dates.",
      });
    }

    const note = args.note ? cleanText(args.note, MAX_LOAN_NOTE_LEN) : undefined;
    const now = Date.now();

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: borrower._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "requested",
      note: note || undefined,
      reminderCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    const idempotencyKey = loanTransitionKey(loanId, "requested", now);
    await ctx.db.insert("automationEvents", {
      idempotencyKey,
      loanId,
      eventType: "request_created",
      direction: "outbound",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Borrow request notification queued",
      workflowName: "01-loan-request-notification",
      attempt: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchLoanNotification, {
      loanId,
      eventType: "request_created",
      idempotencyKey,
    });

    return { _id: loanId };
  },
});

/** Approve or decline a pending borrow request (strictly tool owner only). */
export const decideLoan = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan request not found." });
    }

    if (!canDecideLoan({ id: actor._id }, loan.ownerId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can approve or decline this request.",
      });
    }

    if (!canTransitionLoan(loan.status, args.decision)) {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: `Cannot change loan from "${loan.status}" to "${args.decision}".`,
      });
    }

    const tool = await ctx.db.get(loan.toolId);
    if (!tool || tool.status === "archived") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "The underlying tool listing is no longer active.",
      });
    }

    const now = Date.now();

    if (args.decision === "approved") {
      const otherApproved = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", loan.toolId).eq("status", "approved")
        )
        .collect();

      if (
        otherApproved.some((o) =>
          datesOverlap(loan.startDate, loan.endDate, o.startDate, o.endDate)
        )
      ) {
        throw new ConvexError({
          code: "CONFLICT",
          message: "Another approved loan overlaps those dates.",
        });
      }

      await ctx.db.patch(tool._id, { status: "loaned", updatedAt: now });
    }

    await ctx.db.patch(loan._id, {
      status: args.decision,
      decidedAt: now,
      updatedAt: now,
    });

    const eventType =
      args.decision === "approved" ? "request_approved" : "request_declined";
    const idempotencyKey = loanTransitionKey(loan._id, args.decision, now);

    await ctx.db.insert("automationEvents", {
      idempotencyKey,
      loanId: loan._id,
      eventType,
      direction: "outbound",
      status: "queued",
      channel: "n8n_webhook",
      summary:
        args.decision === "approved"
          ? "Approval notification queued"
          : "Decline notification queued",
      workflowName: "01-loan-request-notification",
      attempt: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchLoanNotification, {
      loanId: loan._id,
      eventType,
      idempotencyKey,
    });

    return { ok: true, status: args.decision };
  },
});

/** Mark an approved loan as returned (strictly tool owner only). */
export const markReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
    }

    if (!canDecideLoan({ id: actor._id }, loan.ownerId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can mark a loan as returned.",
      });
    }

    if (!canTransitionLoan(loan.status, "returned")) {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: `Only approved loans can be marked returned (current: "${loan.status}").`,
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    // Return tool to `available` only if no other approved loan exists on it
    const tool = await ctx.db.get(loan.toolId);
    if (tool && tool.status !== "archived") {
      const remainingApproved = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "approved")
        )
        .collect();
      if (remainingApproved.length === 0) {
        await ctx.db.patch(tool._id, { status: "available", updatedAt: now });
      }
    }

    const idempotencyKey = loanTransitionKey(loan._id, "returned", now);
    await ctx.db.insert("automationEvents", {
      idempotencyKey,
      loanId: loan._id,
      eventType: "loan_returned",
      direction: "outbound",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Return confirmation notification queued",
      workflowName: "01-loan-request-notification",
      attempt: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchLoanNotification, {
      loanId: loan._id,
      eventType: "loan_returned",
      idempotencyKey,
    });

    return { ok: true };
  },
});

/** Cancel a pending request (strictly the borrower who opened it). */
export const cancelRequest = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan request not found." });
    }

    if (!canCancelLoan({ id: actor._id }, loan.borrowerId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only cancel your own borrow requests.",
      });
    }

    if (!canTransitionLoan(loan.status, "cancelled")) {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: "Only pending requests can be cancelled.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "cancelled",
      updatedAt: now,
    });

    const idempotencyKey = loanTransitionKey(loan._id, "cancelled", now);
    await ctx.db.insert("automationEvents", {
      idempotencyKey,
      loanId: loan._id,
      eventType: "request_cancelled",
      direction: "outbound",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Cancellation notification queued",
      workflowName: "01-loan-request-notification",
      attempt: 0,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.webhooks.dispatchLoanNotification, {
      loanId: loan._id,
      eventType: "request_cancelled",
      idempotencyKey,
    });

    return { ok: true };
  },
});
