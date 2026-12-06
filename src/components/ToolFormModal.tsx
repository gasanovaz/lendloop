"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import {
  MAX_TOOL_DESC_LEN,
  MAX_TOOL_NAME_LEN,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
} from "@convex/lib/domain";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/constants";
import { extractErrorMessage } from "@/lib/format";

export interface ToolFormValues {
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}

interface ToolFormModalProps {
  mode: "create" | "edit";
  initial?: ToolFormValues;
  onClose: () => void;
  onSubmit: (values: ToolFormValues) => Promise<void>;
}

export function ToolFormModal({
  mode,
  initial,
  onClose,
  onSubmit,
}: ToolFormModalProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<ToolCategory>(
    initial?.category ?? "power_tools"
  );
  const [condition, setCondition] = useState<ToolCondition>(
    initial?.condition ?? "good"
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Please enter a tool name (at least 2 characters).");
      return;
    }
    if (description.trim().length < 5) {
      setError("Please add a short description (at least 5 characters).");
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        category,
        condition,
        description: description.trim(),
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
      aria-labelledby="tool-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--ll-border)] pb-4">
          <h2
            id="tool-modal-title"
            className="text-lg font-semibold tracking-tight text-[var(--ll-ink)]"
          >
            {mode === "create" ? "List a tool" : "Edit listing"}
          </h2>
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
          <div>
            <label
              htmlFor="tool-name"
              className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
            >
              Tool name
            </label>
            <input
              id="tool-name"
              type="text"
              required
              maxLength={MAX_TOOL_NAME_LEN}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. DeWalt 20V Cordless Hammer Drill"
              className="w-full rounded-xl border border-[var(--ll-border-strong)] bg-white px-3.5 py-2.5 text-sm text-[var(--ll-ink)] outline-none transition focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tool-category"
                className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
              >
                Category
              </label>
              <select
                id="tool-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ToolCategory)}
                className="w-full rounded-xl border border-[var(--ll-border-strong)] bg-white px-3.5 py-2.5 text-sm text-[var(--ll-ink)] outline-none transition focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
              >
                {TOOL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tool-condition"
                className="mb-1.5 block text-sm font-medium text-[var(--ll-ink)]"
              >
                Condition
              </label>
              <select
                id="tool-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value as ToolCondition)}
                className="w-full rounded-xl border border-[var(--ll-border-strong)] bg-white px-3.5 py-2.5 text-sm text-[var(--ll-ink)] outline-none transition focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
              >
                {TOOL_CONDITIONS.map((cond) => (
                  <option key={cond} value={cond}>
                    {CONDITION_LABELS[cond]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="tool-desc"
                className="text-sm font-medium text-[var(--ll-ink)]"
              >
                Short description
              </label>
              <span className="font-mono text-[11px] font-mono-num text-[var(--ll-ink-muted)]">
                {description.length}/{MAX_TOOL_DESC_LEN}
              </span>
            </div>
            <textarea
              id="tool-desc"
              required
              rows={3}
              maxLength={MAX_TOOL_DESC_LEN}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mention included accessories, power source, or pickup instructions (avoid sharing sensitive personal data)."
              className="w-full resize-none rounded-xl border border-[var(--ll-border-strong)] bg-white px-3.5 py-2.5 text-sm text-[var(--ll-ink)] outline-none transition focus:border-[var(--ll-pine)] focus:ring-2 focus:ring-[var(--ll-pine)]/15"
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
              disabled={saving}
              className="rounded-xl bg-[var(--ll-pine)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--ll-pine-hover)] disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : mode === "create"
                  ? "Publish tool"
                  : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
