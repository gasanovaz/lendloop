import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { categoryValidator, conditionValidator } from "./schema";
import { requireUser } from "./lib/auth";
import {
  canDeleteTool,
  canEditTool,
  cleanText,
  loanTransitionKey,
  MAX_TOOL_DESC_LEN,
  MAX_TOOL_NAME_LEN,
} from "./lib/domain";

/**
 * PUBLIC (unauthenticated) query — strict data minimization!
 * Returns ONLY `_id`, `name`, and `category` of currently available tools.
 * Zero owner names, emails, user IDs, descriptions, or loan history ever leave the server.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const available = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "available"))
      .collect();

    return available
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }));
  },
});

/**
 * AUTHENTICATED catalog view — all non-archived tools with availability status,
 * optional category filter, and lender trust badge (never exposes owner email).
 */
export const listAuthenticated = query({
  args: {
    category: v.optional(categoryValidator),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category_status", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();

    const visible = tools.filter((t) => t.status !== "archived");

    const ownerCache = new Map<
      string,
      { displayName: string; isTrustedLender: boolean }
    >();
    const results = [];

    for (const tool of visible.sort((a, b) => b.createdAt - a.createdAt)) {
      let ownerInfo = ownerCache.get(tool.ownerId);
      if (!ownerInfo) {
        const owner = await ctx.db.get(tool.ownerId);
        ownerInfo = {
          displayName: owner?.displayName ?? "Neighbor",
          isTrustedLender: owner?.isTrustedLender ?? false,
        };
        ownerCache.set(tool.ownerId, ownerInfo);
      }

      results.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        status: tool.status,
        ownerDisplayName: ownerInfo.displayName,
        ownerIsTrusted: ownerInfo.isTrustedLender,
        isOwnTool: tool.ownerId === actor._id,
        canEdit: canEditTool({ id: actor._id, role: actor.role }, tool.ownerId),
        canDelete: canDeleteTool({ id: actor._id, role: actor.role }, tool.ownerId),
        createdAt: tool.createdAt,
      });
    }

    return results;
  },
});

/** AUTHENTICATED "My listings" view — returns only tools owned by the caller. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    const mine = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", actor._id))
      .collect();

    return mine
      .filter((t) => t.status !== "archived")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        status: tool.status,
        createdAt: tool.createdAt,
        updatedAt: tool.updatedAt,
      }));
  },
});

/** AUTHENTICATED — create a new tool listing owned strictly by the signed-in caller. */
export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const name = cleanText(args.name, MAX_TOOL_NAME_LEN);
    const description = cleanText(args.description, MAX_TOOL_DESC_LEN);

    if (name.length < 2) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Tool name must be at least 2 characters.",
      });
    }
    if (description.length < 5) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Please provide a short description (at least 5 characters).",
      });
    }

    const now = Date.now();
    const id = await ctx.db.insert("tools", {
      ownerId: actor._id,
      name,
      category: args.category,
      condition: args.condition,
      description,
      status: "available",
      createdAt: now,
      updatedAt: now,
    });

    return { _id: id };
  },
});

/**
 * AUTHENTICATED — edit a tool listing.
 * RBAC: strictly owner-only (even admins remove violating items instead of rewriting owner copy).
 */
export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.status === "archived") {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool listing not found.",
      });
    }

    if (!canEditTool({ id: actor._id, role: actor.role }, tool.ownerId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only edit your own tool listings.",
      });
    }

    const name = cleanText(args.name, MAX_TOOL_NAME_LEN);
    const description = cleanText(args.description, MAX_TOOL_DESC_LEN);
    if (name.length < 2) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Tool name must be at least 2 characters.",
      });
    }
    if (description.length < 5) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: "Please provide a short description (at least 5 characters).",
      });
    }

    await ctx.db.patch(tool._id, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });

    return { ok: true };
  },
});

/**
 * AUTHENTICATED — remove (soft-archive) a tool listing.
 * RBAC: owner can delete own listing; `admin` can remove ANY listing.
 * Prevents deleting a tool with an active approved loan unless actor is `admin`.
 */
export const remove = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.status === "archived") {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool listing not found.",
      });
    }

    if (!canDeleteTool({ id: actor._id, role: actor.role }, tool.ownerId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only remove your own tool listings.",
      });
    }

    const activeApproved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "approved")
      )
      .first();

    if (activeApproved && actor.role !== "admin") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Mark the active loan as returned before deleting this listing.",
      });
    }

    const now = Date.now();
    // Auto-decline any still-pending requests so borrowers are never stuck waiting
    const pendingRequests = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "requested")
      )
      .collect();

    for (const req of pendingRequests) {
      await ctx.db.patch(req._id, {
        status: "declined",
        decidedAt: now,
        updatedAt: now,
      });

      const idempotencyKey = loanTransitionKey(req._id, "declined", now);
      await ctx.db.insert("automationEvents", {
        idempotencyKey,
        loanId: req._id,
        eventType: "request_declined",
        direction: "outbound",
        status: "queued",
        channel: "n8n_webhook",
        summary: "Auto-decline notification queued (listing removed)",
        workflowName: "01-loan-request-notification",
        attempt: 0,
        createdAt: now,
        updatedAt: now,
      });

      await ctx.scheduler.runAfter(0, internal.webhooks.dispatchLoanNotification, {
        loanId: req._id,
        eventType: "request_declined",
        idempotencyKey,
      });
    }

    await ctx.db.patch(tool._id, {
      status: "archived",
      updatedAt: now,
    });

    return { ok: true, declinedPending: pendingRequests.length };
  },
});
