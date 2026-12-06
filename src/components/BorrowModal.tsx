"use client";

import { useState, type FormEvent } from "react";
import { Calendar, X } from "lucide-react";
import {
  MAX_LOAN_NOTE_LEN,
  todayIsoUtc,
  validateLoanDateRange,
} from "@convex/lib/domain";
import { addDaysIso, extractErrorMessage } from "@/lib/format";

interface BorrowModalProps {
  toolName: string;
  ownerDisplayName: string;
  onClose: () => void;
  onSubmit: (values: {
    startDate: string;
    endDate: string;
    note?: string;
  }) => Promise<void>;
}

export function BorrowModal({
  toolName,
  ownerDisplayName,
  onClose,
  onSubmit,
}: BorrowModalProps) {
  const today = todayIsoUtc();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDaysIso(today, 2));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = validateLoanDateRange(startDate, endDate, today);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!preview.ok) {
      setError(preview.error);
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        startDate,
        endDate,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="borrow-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--ll-border)] pb-4">
          <div>
            <h2
              id="borrow-modal-title"
              className="text-lg font-semibold tracking-tight text-[var(--ll-ink)]"
            >
              Request to borrow
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ll-ink-muted)]">
              {toolName} · owned by {ownerDisplayName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-muted)] hover:text-[var(--ll-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="loan-start"
                className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
              >
                Start date
              </label>
              <input
                id="loan-start"
                type="date"
                required
                min={today}
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (endDate < next) setEndDate(next);
                }}
                className="w-full rounded-xl border border-[var(--ll-border-strong)] bg-white px-3 py-2 text-sm font-mono font-mono-num text-[var(--ll-ink)] outline-none focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
              />
            </div>

            <div>
              <label
                htmlFor="loan-end"
                className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
              >
                Return date
              </label>
              <input
                id="loan-end"
                type="date"
                required
                min={startDate || today}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--ll-border-strong)] bg-white px-3 py-2 text-sm font-mono font-mono-num text-[var(--ll-ink)] outline-none focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-[var(--ll-surface-muted)] px-3.5 py-2 text-xs text-[var(--ll-ink-muted)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--ll-pine)]" />
            {preview.ok ? (
              <span>
                Requested duration:{" "}
                <strong className="font-semibold text-[var(--ll-ink)]">
                  {preview.days} {preview.days === 1 ? "day" : "days"}
                </strong>
                . The owner will be notified automatically via n8n.
              </span>
            ) : (
              <span className="text-[var(--ll-crimson)]">{preview.error}</span>
            )}
          </div>

          <div>
            <label
              htmlFor="loan-note"
              className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
            >
              Note for owner{" "}
              <span className="font-normal text-[var(--ll-ink-muted)]">(optional)</span>
            </label>
            <textarea
              id="loan-note"
              rows={2}
              maxLength={MAX_LOAN_NOTE_LEN}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Hanging shelves Saturday morning, happy to pick up Friday evening."
              className="w-full resize-none rounded-xl border border-[var(--ll-border-strong)] bg-white px-3.5 py-2 text-sm text-[var(--ll-ink)] outline-none focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[var(--ll-crimson)]/30 bg-[var(--ll-crimson-soft)] px-3.5 py-2 text-xs text-[var(--ll-crimson)]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--ll-border-strong)] px-4 py-2 text-sm font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !preview.ok}
              className="rounded-xl bg-[var(--ll-pine)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--ll-pine-hover)] disabled:opacity-60"
            >
              {saving ? "Sending..." : "Send request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
