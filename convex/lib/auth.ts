import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { UserRole } from "./domain";

type DbCtx = QueryCtx | MutationCtx;

/**
 * Parses fail-closed admin email allowlist from Convex environment variable.
 * Empty / unset means zero automatic admins.
 */
export function parseAdminEmailAllowlist(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.includes("@"))
  );
}

/**
 * Resolves the authenticated Convex user document strictly from Clerk's verified JWT.
 * Returns null if the caller is unauthenticated or not yet provisioned.
 */
export async function getCurrentUserOrNull(ctx: DbCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  return await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

/**
 * Requires a valid signed-in session AND provisioned user row.
 * Throws structured `UNAUTHENTICATED` ConvexError otherwise.
 */
export async function requireUser(ctx: DbCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHENTICATED",
      message: "You must sign in to perform this action.",
    });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) {
    throw new ConvexError({
      code: "USER_NOT_PROVISIONED",
      message: "Account profile is still initializing. Please retry in a moment.",
    });
  }
  return user;
}

/**
 * Requires an authenticated user with server-verified `admin` role.
 * Never inspects client-supplied flags or headers.
 */
export async function requireAdmin(ctx: DbCtx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Administrator permissions are required for this action.",
    });
  }
  return user;
}

/**
 * Resolves the initial role for a freshly provisioned user from Clerk claims or
 * the server-side `LENDLOOP_ADMIN_EMAILS` allowlist (fail-closed -> `user`).
 */
export function resolveProvisionedRole(email: string, claimRole?: unknown): UserRole {
  const allowlist = parseAdminEmailAllowlist(process.env.LENDLOOP_ADMIN_EMAILS);
  if (email && allowlist.has(email.toLowerCase())) {
    return "admin";
  }
  // Only accept Clerk JWT claim if explicitly configured in the Clerk "convex" template
  if (claimRole === "admin") {
    return "admin";
  }
  return "user";
}
