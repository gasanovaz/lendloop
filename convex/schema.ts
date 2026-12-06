import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const roleValidator = v.union(v.literal("user"), v.literal("admin"));

export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("hand_tools"),
  v.literal("automotive"),
  v.literal("electronics"),
  v.literal("other")
);

export const conditionValidator = v.union(
  v.literal("like_new"),
  v.literal("good"),
  v.literal("fair")
);

export const toolStatusValidator = v.union(
  v.literal("available"),
  v.literal("loaned"),
  v.literal("archived")
);

export const loanStatusValidator = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
  v.literal("cancelled")
);

export const automationEventTypeValidator = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("loan_returned"),
  v.literal("request_cancelled"),
  v.literal("overdue_reminder"),
  v.literal("workflow_error")
);

export const automationDeliveryStatusValidator = v.union(
  v.literal("queued"),
  v.literal("sent"),
  v.literal("failed"),
  v.literal("skipped")
);

export default defineSchema({
  users: defineTable({
    /** Verified Clerk `subject` (`user_...`) derived strictly from JWT. */
    clerkId: v.string(),
    /** Display handle shown only to authenticated neighbors (never on public page). */
    displayName: v.string(),
    /** Contact email kept private — used only for minimal notification routing. */
    email: v.string(),
    /** Server-managed role. Cannot be escalated from client arguments. */
    role: roleValidator,
    /** Admin-managed trust badge surfaced to authenticated borrowers. */
    isTrustedLender: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"])
    .index("by_role", ["role"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    /** Derived lifecycle state (`archived` hides tool cleanly without breaking loan audit trail). */
    status: toolStatusValidator,
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_status", ["status"])
    .index("by_category_status", ["category", "status"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    /** ISO calendar date YYYY-MM-DD (inclusive). */
    startDate: v.string(),
    /** ISO calendar date YYYY-MM-DD (inclusive). */
    endDate: v.string(),
    status: loanStatusValidator,
    /** Optional short note from borrower (sanitized & length-bounded). */
    note: v.optional(v.string()),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    lastReminderDate: v.optional(v.string()),
    lastReminderStatus: v.optional(automationDeliveryStatusValidator),
    reminderCount: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_tool_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status_end_date", ["status", "endDate"]),

  /**
   * Append-only audit & idempotency log for outbound webhooks and n8n write-backs.
   * `idempotencyKey` prevents duplicate reminders or notifications on retries.
   */
  automationEvents: defineTable({
    idempotencyKey: v.string(),
    loanId: v.optional(v.id("loans")),
    eventType: automationEventTypeValidator,
    direction: v.union(v.literal("outbound"), v.literal("inbound")),
    status: automationDeliveryStatusValidator,
    channel: v.string(),
    summary: v.string(),
    workflowName: v.string(),
    executionId: v.optional(v.string()),
    attempt: v.number(),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_idempotency_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"])
    .index("by_created_at", ["createdAt"]),
});
