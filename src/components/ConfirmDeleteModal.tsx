"use client";

import { AlertTriangle, X } from "lucide-react";
import { useEffect, useState } from "react";

interface ConfirmDeleteModalProps {
  toolName: string;
  isAdminAction: boolean;
  isLoaned: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

/**
 * Accessible confirmation dialog replacing native `window.confirm` when removing a listing.
 * Supports Escape dismissal, backdrop click cancel, and pending busy state.
 */
export function ConfirmDeleteModal({
  toolName,
  isAdminAction,
  isLoaned,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ll-crimson-soft)] text-[var(--ll-crimson)]">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <h2
              id="confirm-delete-title"
              className="text-base font-semibold text-[var(--ll-ink)]"
            >
              {isAdminAction ? "Remove listing (Admin)" : "Delete tool listing"}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-muted)] hover:text-[var(--ll-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[var(--ll-ink-muted)]">
          Remove{" "}
          <span className="font-semibold text-[var(--ll-ink)]">
            &ldquo;{toolName}&rdquo;
          </span>{" "}
          from the active LendLoop catalog? Any still-pending borrow requests will
          be declined and borrowers will be notified automatically via{" "}
          <code className="font-mono text-xs">n8n</code>. Existing loan history is
          preserved for auditability.
        </p>

        {isLoaned && isAdminAction && (
          <p className="mt-3 rounded-xl border border-[var(--ll-amber)]/30 bg-[var(--ll-amber-soft)] px-3 py-2 text-xs text-[var(--ll-amber)]">
            This tool currently has an approved active loan. Removing it as an
            admin archives the listing while keeping the loan record intact.
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-[var(--ll-border-strong)] px-4 py-2 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className="rounded-xl bg-[var(--ll-crimson)] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-60"
          >
            {submitting
              ? "Removing..."
              : isAdminAction
                ? "Remove listing"
                : "Delete listing"}
          </button>
        </div>
      </div>
    </div>
  );
}
