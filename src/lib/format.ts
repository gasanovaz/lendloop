export function formatRelativeTime(timestampMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return diffDay === 1 ? "1 day ago" : `${diffDay} days ago`;
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return startDate;
  return `${startDate} -> ${endDate}`;
}

export function extractErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const maybeData = (err as { data?: unknown }).data;
    if (maybeData && typeof maybeData === "object") {
      const msg = (maybeData as { message?: unknown }).message;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
    if (err instanceof Error && err.message) {
      // Strip verbose Convex stack prefixes for crisp user-facing messages
      const match = err.message.match(/ConvexError:\s*(.+?)(?:\n|$)/);
      if (match?.[1]) return match[1].trim();
      return err.message;
    }
  }
  return "Something went wrong. Please try again.";
}

export function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00.000Z`);
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}
