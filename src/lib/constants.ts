import type { ToolCategory, ToolCondition, LoanStatus } from "@convex/lib/domain";

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  power_tools: "Power Tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  hand_tools: "Hand Tools",
  automotive: "Automotive",
  electronics: "Electronics",
  other: "Other",
};

export const CONDITION_LABELS: Record<ToolCondition, string> = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
};

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  requested: "Pending approval",
  approved: "Approved",
  declined: "Declined",
  returned: "Returned",
  cancelled: "Cancelled",
};

export function isClerkConfigured(): boolean {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  return (
    (key.startsWith("pk_test_") || key.startsWith("pk_live_")) &&
    !key.includes("replace_me")
  );
}

export function isConvexConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  return (
    url.startsWith("https://") &&
    url.includes(".convex.") &&
    !url.includes("your-deployment")
  );
}

export function isFullStackConfigured(): boolean {
  return isClerkConfigured() && isConvexConfigured();
}
