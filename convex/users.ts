import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getCurrentUserOrNull,
  requireAdmin,
  requireUser,
  resolveProvisionedRole,
} from "./lib/auth";
import { canMarkTrustedLender, cleanText } from "./lib/domain";

/**
 * Idempotently creates or updates the signed-in user's profile strictly from the
 * verified Clerk JWT. Client arguments cannot change `role` or `isTrustedLender`.
 */
export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Sign in required.",
      });
    }

    const email = (identity.email ?? "").trim().toLowerCase();
    const fallbackName = email ? email.split("@")[0] ?? "Neighbor" : "Neighbor";
    const displayName = cleanText(
      identity.name ?? identity.nickname ?? fallbackName,
      60
    ) || "Neighbor";
    const claimRole = (identity as Record<string, unknown>).role;
    const emailVerified =
      typeof identity.emailVerified === "boolean"
        ? identity.emailVerified
        : undefined;
    const now = Date.now();

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const resolvedRole =
        existing.role === "admin"
          ? "admin"
          : resolveProvisionedRole(email || existing.email, claimRole, emailVerified);

      if (
        existing.displayName !== displayName ||
        (email && existing.email !== email) ||
        existing.role !== resolvedRole
      ) {
        await ctx.db.patch(existing._id, {
          displayName,
          email: email || existing.email,
          role: resolvedRole,
          updatedAt: now,
        });
      }
      return {
        _id: existing._id,
        displayName,
        role: resolvedRole,
        isTrustedLender: existing.isTrustedLender,
      };
    }

    const role = resolveProvisionedRole(email, claimRole, emailVerified);
    const id = await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName,
      email,
      role,
      isTrustedLender: false,
      createdAt: now,
      updatedAt: now,
    });

    return {
      _id: id,
      displayName,
      role,
      isTrustedLender: false,
    };
  },
});

/** Returns the current signed-in user's minimal profile (never leaks Clerk secrets). */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUserOrNull(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

/** Admin-only directory of neighbors so admins can review & toggle `Trusted Lender`. */
export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const allUsers = await ctx.db.query("users").collect();
    const allTools = await ctx.db.query("tools").collect();

    const toolCountByOwner = new Map<string, number>();
    for (const tool of allTools) {
      if (tool.status === "archived") continue;
      toolCountByOwner.set(
        tool.ownerId,
        (toolCountByOwner.get(tool.ownerId) ?? 0) + 1
      );
    }

    return allUsers
      .map((u) => ({
        _id: u._id,
        displayName: u.displayName,
        role: u.role,
        isTrustedLender: u.isTrustedLender,
        activeListings: toolCountByOwner.get(u._id) ?? 0,
        createdAt: u.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Admin-only mutation: marks or unmarks a neighbor as a "Trusted Lender".
 * Enforced strictly inside Convex regardless of UI state.
 */
export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    isTrustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    if (!canMarkTrustedLender({ role: actor.role })) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only administrators can update Trusted Lender status.",
      });
    }

    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found.",
      });
    }

    await ctx.db.patch(target._id, {
      isTrustedLender: args.isTrustedLender,
      updatedAt: Date.now(),
    });

    return {
      userId: target._id,
      isTrustedLender: args.isTrustedLender,
    };
  },
});
