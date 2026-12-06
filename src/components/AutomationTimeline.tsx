"use client";

import { AlertCircle, CheckCircle2, Clock, Slash } from "lucide-react";
import { formatRelativeTime } from "@/lib/format";

export interface AutomationEventSummary {
  _id: string;
  eventType: string;
  status: "queued" | "sent" | "failed" | "skipped";
  channel: string;
  summary: string;
  updatedAt: number;
}

export function AutomationTimeline({
  events,
}: {
  events: AutomationEventSummary[];
}) {
  if (events.length === 0) return null;

  return (
    <div className="mt-3 border-t border-[var(--ll-border)] pt-2.5">
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--ll-ink-muted)]">
        Recent automation activity
      </p>
      <ul className="space-y-1">
        {events.map((ev) => {
          const Icon =
            ev.status === "sent"
              ? CheckCircle2
              : ev.status === "failed"
                ? AlertCircle
                : ev.status === "skipped"
                  ? Slash
                  : Clock;

          const tone =
            ev.status === "sent"
              ? "text-[var(--ll-pine)]"
              : ev.status === "failed"
                ? "text-[var(--ll-crimson)]"
                : "text-[var(--ll-ink-muted)]";

          return (
            <li
              key={ev._id}
              className="flex items-start justify-between gap-3 text-xs text-[var(--ll-ink-muted)]"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Icon className={`h-3.5 w-3.5 shrink-0 ${tone}`} />
                <span className="truncate">{ev.summary}</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] font-mono-num text-[var(--ll-ink-muted)]">
                {formatRelativeTime(ev.updatedAt)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
