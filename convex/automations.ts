import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import {
  automationDeliveryStatusValidator,
  automationEventTypeValidator,
} from "./schema";
import { requireAdmin } from "./lib/auth";
import {
  cleanText,
  diffDaysInclusive,
  isLoanOverdue,
  overdueReminderKey,
  redactEmailForLog,
  shouldUpdateAutomationStatus,
  todayIsoUtc,
} from "./lib/domain";

/** Minimal payload prepared for outbound loan notification webhook (data minimization). */
export const getMinimalNotificationPayload = internalQuery({
  args: {
    loanId: v.id("loans"),
    eventType: automationEventTypeValidator,
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return null;

    const tool = await ctx.db.get(loan.toolId);
    const owner = await ctx.db.get(loan.ownerId);
    const borrower = await ctx.db.get(loan.borrowerId);

    // Send ONLY the recipient actually notified by this event (data minimization!)
    const notifyOwner =
      args.eventType === "request_created" || args.eventType === "request_cancelled";
    const recipient = notifyOwner ? owner : borrower;
    const counterpart = notifyOwner ? borrower : owner;

    return {
      loanId: loan._id,
      eventType: args.eventType,
      status: loan.status,
      toolName: tool?.name ?? "Neighborhood tool",
      toolCategory: tool?.category ?? "other",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientRole: notifyOwner ? "owner" : "borrower",
      recipientName: recipient?.displayName ?? "Neighbor",
      recipientEmail: recipient?.email ?? "",
      counterpartName: counterpart?.displayName ?? "Neighbor",
      occurredAt: new Date(loan.updatedAt).toISOString(),
    };
  },
});

/** Updates an existing outbound event record with delivery result / attempt count. */
export const recordOutboundAttempt = internalMutation({
  args: {
    idempotencyKey: v.string(),
    status: automationDeliveryStatusValidator,
    attempt: v.number(),
    summary: v.string(),
    errorMessage: v.optional(v.string()),
    executionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    const now = Date.now();
    if (!existing) return;

    // Monotonic guard: if n8n's signed inbound write-back already settled this event
    // as `sent`, never downgrade or clobber it with a late HTTP response / timeout.
    if (!shouldUpdateAutomationStatus(existing.status, args.status)) {
      return;
    }

    await ctx.db.patch(existing._id, {
      status: args.status,
      attempt: args.attempt,
      summary: cleanText(args.summary, 180),
      errorMessage: args.errorMessage
        ? cleanText(args.errorMessage, 300)
        : undefined,
      executionId: args.executionId ?? existing.executionId,
      updatedAt: now,
    });
  },
});

/**
 * Returns ONLY approved loans past `endDate` that have NOT yet been reminded today (UTC).
 * Minimizes exposed fields to what n8n needs to deliver an overdue reminder.
 */
export const listOverdueForN8n = internalQuery({
  args: {
    asOfDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const today = args.asOfDate ?? todayIsoUtc();
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status_end_date", (q) =>
        q.eq("status", "approved").lt("endDate", today)
      )
      .collect();

    const due = [];
    for (const loan of approved) {
      if (!isLoanOverdue(loan, today)) continue;
      const key = overdueReminderKey(loan._id, today);
      const alreadySent = await ctx.db
        .query("automationEvents")
        .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", key))
        .unique();
      if (alreadySent && alreadySent.status === "sent") {
        continue;
      }

      const tool = await ctx.db.get(loan.toolId);
      const borrower = await ctx.db.get(loan.borrowerId);
      const owner = await ctx.db.get(loan.ownerId);

      const daysOverdue = Math.max(1, diffDaysInclusive(loan.endDate, today) - 1);

      due.push({
        loanId: loan._id,
        idempotencyKey: key,
        toolName: tool?.name ?? "Neighborhood tool",
        dueDate: loan.endDate,
        daysOverdue,
        borrowerName: borrower?.displayName ?? "Neighbor",
        borrowerEmail: borrower?.email ?? "",
        ownerDisplayName: owner?.displayName ?? "Neighbor",
        priorReminders: loan.reminderCount,
      });
    }

    return {
      asOfDate: today,
      count: due.length,
      loans: due,
    };
  },
});

/**
 * Idempotent write-back from n8n (both overdue reminders and notification confirmations).
 * Repeated retries with the same `idempotencyKey` are acknowledged without creating
 * duplicate audit rows or double-incrementing `loan.reminderCount`.
 */
export const recordInboundStatus = internalMutation({
  args: {
    idempotencyKey: v.string(),
    loanId: v.optional(v.string()),
    eventType: automationEventTypeValidator,
    status: automationDeliveryStatusValidator,
    channel: v.string(),
    summary: v.string(),
    workflowName: v.string(),
    executionId: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    recipientEmailHint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const cleanKey = cleanText(args.idempotencyKey, 160);
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", cleanKey))
      .unique();

    const now = Date.now();
    if (existing) {
      // Allow a previously `failed` or `queued` record to transition to `sent`,
      // but never duplicate an already-settled `sent` write-back!
      if (existing.status === "sent") {
        return { duplicate: true, eventId: existing._id, status: existing.status };
      }
      await ctx.db.patch(existing._id, {
        status: args.status,
        attempt: existing.attempt + 1,
        channel: cleanText(args.channel, 40),
        summary: cleanText(args.summary, 180),
        executionId: args.executionId
          ? cleanText(args.executionId, 80)
          : existing.executionId,
        errorMessage: args.errorMessage
          ? cleanText(args.errorMessage, 300)
          : undefined,
        updatedAt: now,
      });

      if (
        args.eventType === "overdue_reminder" &&
        args.status === "sent" &&
        existing.loanId
      ) {
        const loan = await ctx.db.get(existing.loanId);
        if (loan) {
          await ctx.db.patch(loan._id, {
            lastReminderDate: todayIsoUtc(now),
            lastReminderStatus: "sent",
            reminderCount: loan.reminderCount + 1,
            updatedAt: now,
          });
        }
      }
      return { duplicate: false, updated: true, eventId: existing._id };
    }

    const normalizedLoanId = args.loanId
      ? ctx.db.normalizeId("loans", args.loanId)
      : null;

    const redactedHint = args.recipientEmailHint
      ? ` (${redactEmailForLog(args.recipientEmailHint)})`
      : "";

    const eventId = await ctx.db.insert("automationEvents", {
      idempotencyKey: cleanKey,
      loanId: normalizedLoanId ?? undefined,
      eventType: args.eventType,
      direction: "inbound",
      status: args.status,
      channel: cleanText(args.channel, 40),
      summary: cleanText(`${args.summary}${redactedHint}`, 180),
      workflowName: cleanText(args.workflowName, 80),
      executionId: args.executionId
        ? cleanText(args.executionId, 80)
        : undefined,
      attempt: 1,
      errorMessage: args.errorMessage
        ? cleanText(args.errorMessage, 300)
        : undefined,
      createdAt: now,
      updatedAt: now,
    });

    if (args.eventType === "overdue_reminder" && normalizedLoanId) {
      const loan = await ctx.db.get(normalizedLoanId);
      if (loan) {
        await ctx.db.patch(loan._id, {
          lastReminderDate: todayIsoUtc(now),
          lastReminderStatus: args.status,
          reminderCount:
            args.status === "sent" ? loan.reminderCount + 1 : loan.reminderCount,
          updatedAt: now,
        });
      }
    }

    return { duplicate: false, eventId, status: args.status };
  },
});

/** Admin-only visibility into recent n8n automation executions & errors. */
export const listRecentForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_created_at")
      .order("desc")
      .take(30);

    return events.map((e) => ({
      _id: e._id,
      idempotencyKey: e.idempotencyKey,
      loanId: e.loanId,
      eventType: e.eventType,
      direction: e.direction,
      status: e.status,
      channel: e.channel,
      summary: e.summary,
      workflowName: e.workflowName,
      attempt: e.attempt,
      errorMessage: e.errorMessage,
      updatedAt: e.updatedAt,
    }));
  },
});
