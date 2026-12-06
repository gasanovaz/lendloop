"use client";

import { UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  Check,
  Edit3,
  Inbox,
  Layers,
  PackageCheck,
  Plus,
  Search,
  Send,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  TOOL_CATEGORIES,
  type LoanStatus,
  type ToolCategory,
  type ToolCondition,
} from "@convex/lib/domain";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LOAN_STATUS_LABELS,
} from "@/lib/constants";
import {
  extractErrorMessage,
  formatDateRange,
  formatRelativeTime,
} from "@/lib/format";
import {
  AutomationTimeline,
  type AutomationEventSummary,
} from "./AutomationTimeline";
import { BorrowModal } from "./BorrowModal";
import { ConfirmDeleteModal } from "./ConfirmDeleteModal";
import { Logo } from "./Logo";
import { ToolFormModal, type ToolFormValues } from "./ToolFormModal";

type ActiveTab = "browse" | "listings" | "requests" | "incoming" | "admin";

interface ToastState {
  tone: "ok" | "err";
  message: string;
}

function LoanStatusPill({
  status,
  isOverdue,
}: {
  status: LoanStatus;
  isOverdue: boolean;
}) {
  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ll-crimson-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ll-crimson)]">
        <AlertTriangle className="h-3 w-3" />
        Overdue
      </span>
    );
  }
  const styles: Record<LoanStatus, string> = {
    requested: "bg-[var(--ll-amber-soft)] text-[var(--ll-amber)]",
    approved: "bg-[var(--ll-pine-soft)] text-[var(--ll-pine)]",
    declined: "bg-[var(--ll-surface-muted)] text-[var(--ll-ink-muted)]",
    returned: "bg-[var(--ll-surface-muted)] text-[var(--ll-ink)]",
    cancelled: "bg-[var(--ll-surface-muted)] text-[var(--ll-ink-muted)]",
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {LOAN_STATUS_LABELS[status]}
    </span>
  );
}

export function Dashboard() {
  const syncCurrentUser = useMutation(api.users.syncCurrentUser);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    let active = true;
    syncCurrentUser({})
      .then(() => {
        if (active) setSynced(true);
      })
      .catch(() => {
        if (active) setSynced(true);
      });
    return () => {
      active = false;
    };
  }, [syncCurrentUser]);

  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<ActiveTab>("browse");
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory | "all">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<{
    _id: Id<"tools">;
    values: ToolFormValues;
  } | null>(null);
  const [borrowingTool, setBorrowingTool] = useState<{
    _id: Id<"tools">;
    name: string;
    ownerDisplayName: string;
  } | null>(null);
  const [deletingTool, setDeletingTool] = useState<{
    _id: Id<"tools">;
    name: string;
    isAdminAction: boolean;
    isLoaned: boolean;
    okMessage: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isProvisioned = Boolean(synced && me);
  const isAdmin = me?.role === "admin";

  const catalog = useQuery(
    api.tools.listAuthenticated,
    isProvisioned
      ? selectedCategory === "all"
        ? {}
        : { category: selectedCategory }
      : "skip"
  );
  const myListings = useQuery(api.tools.listMine, isProvisioned ? {} : "skip");
  const myRequests = useQuery(
    api.loans.listMyRequests,
    isProvisioned ? {} : "skip"
  );
  const incoming = useQuery(
    api.loans.listIncomingRequests,
    isProvisioned ? {} : "skip"
  );

  const adminLoans = useQuery(
    api.loans.listAllForAdmin,
    isProvisioned && isAdmin && tab === "admin" ? {} : "skip"
  );
  const adminUsers = useQuery(
    api.users.listForAdmin,
    isProvisioned && isAdmin && tab === "admin" ? {} : "skip"
  );
  const adminEvents = useQuery(
    api.automations.listRecentForAdmin,
    isProvisioned && isAdmin && tab === "admin" ? {} : "skip"
  );

  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const requestLoan = useMutation(api.loans.requestLoan);
  const decideLoan = useMutation(api.loans.decideLoan);
  const markReturned = useMutation(api.loans.markReturned);
  const cancelRequest = useMutation(api.loans.cancelRequest);
  const setTrustedLender = useMutation(api.users.setTrustedLender);

  function notify(tone: "ok" | "err", message: string) {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }

  async function runAction(id: string, fn: () => Promise<void>, okMessage: string) {
    setBusyId(id);
    try {
      await fn();
      notify("ok", okMessage);
    } catch (err) {
      notify("err", extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const pendingIncomingCount = (incoming ?? []).filter(
    (l) => l.status === "requested"
  ).length;
  const activeOutgoingCount = (myRequests ?? []).filter(
    (l) => l.status === "requested" || l.status === "approved"
  ).length;

  const filteredCatalog = useMemo(() => {
    if (!catalog) return undefined;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.ownerDisplayName.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--ll-border)] bg-[var(--ll-bg)]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2.5 sm:gap-3">
            {me?.isTrustedLender && (
              <span className="hidden items-center gap-1 rounded-full bg-[var(--ll-pine-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ll-pine)] sm:inline-flex">
                <BadgeCheck className="h-3.5 w-3.5" />
                Trusted Lender
              </span>
            )}
            {isAdmin && (
              <span className="hidden items-center gap-1 rounded-full border border-[var(--ll-amber)]/30 bg-[var(--ll-amber-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ll-amber)] sm:inline-flex">
                <Shield className="h-3.5 w-3.5" />
                Admin
              </span>
            )}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ll-pine)] px-3.5 py-2 text-sm font-medium text-white transition hover:bg-[var(--ll-pine-hover)]"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">List a tool</span>
              <span className="sm:hidden">List</span>
            </button>
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {!synced || !me ? (
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-10 text-center text-sm text-[var(--ll-ink-muted)]">
            Initializing your secure neighborhood profile...
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-4 border-b border-[var(--ll-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--ll-ink)]">
                  Welcome back, {me.displayName}
                </h1>
                <p className="mt-1 text-sm text-[var(--ll-ink-muted)]">
                  Borrow what you need. Lend what you don&apos;t.
                </p>
              </div>

              <nav
                aria-label="Workspace views"
                className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-1"
              >
                {(
                  [
                    { id: "browse", label: "All tools", icon: Layers, badge: 0 },
                    {
                      id: "listings",
                      label: "My listings",
                      icon: PackageCheck,
                      badge: myListings?.length ?? 0,
                    },
                    {
                      id: "requests",
                      label: "My requests",
                      icon: Send,
                      badge: activeOutgoingCount,
                    },
                    {
                      id: "incoming",
                      label: "Incoming",
                      icon: Inbox,
                      badge: pendingIncomingCount,
                    },
                    ...(isAdmin
                      ? [
                          {
                            id: "admin" as const,
                            label: "Admin",
                            icon: Shield,
                            badge: 0,
                          },
                        ]
                      : []),
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                        active
                          ? "bg-[var(--ll-pine)] text-white"
                          : "text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-muted)] hover:text-[var(--ll-ink)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                      {item.badge > 0 && (
                        <span
                          className={`ml-0.5 rounded-full px-1.5 py-0.2 font-mono text-[11px] font-mono-num ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-[var(--ll-surface-muted)] text-[var(--ll-ink)]"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {toast && (
              <div
                role="status"
                className={`mt-5 flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
                  toast.tone === "ok"
                    ? "border-[var(--ll-pine)]/25 bg-[var(--ll-pine-soft)] text-[var(--ll-pine)]"
                    : "border-[var(--ll-crimson)]/25 bg-[var(--ll-crimson-soft)] text-[var(--ll-crimson)]"
                }`}
              >
                <span>{toast.message}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  aria-label="Dismiss message"
                  className="p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* VIEW 1: ALL TOOLS */}
            {tab === "browse" && (
              <section className="mt-6">
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("all")}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        selectedCategory === "all"
                          ? "bg-[var(--ll-ink)] text-white"
                          : "border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:border-[var(--ll-border-strong)]"
                      }`}
                    >
                      All categories
                    </button>
                    {TOOL_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          selectedCategory === cat
                            ? "bg-[var(--ll-ink)] text-white"
                            : "border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:border-[var(--ll-border-strong)]"
                        }`}
                      >
                        {CATEGORY_LABELS[cat]}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full shrink-0 sm:w-60">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ll-ink-muted)]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search tools..."
                      aria-label="Search tools"
                      maxLength={80}
                      className="w-full rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] py-1.5 pl-8 pr-8 text-xs text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-muted)] focus:border-[var(--ll-pine)] focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {filteredCatalog === undefined ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-44 animate-pulse rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]"
                      />
                    ))}
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface)] p-10 text-center">
                    <p className="text-sm font-medium text-[var(--ll-ink)]">
                      {searchQuery.trim()
                        ? `No tools match "${searchQuery.trim()}"`
                        : "No tools match this category"}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ll-ink-muted)]">
                      {searchQuery.trim()
                        ? "Try a different keyword or clear the search filter."
                        : "Switch filters or list one of your own tools."}
                    </p>
                    {(searchQuery.trim() || selectedCategory !== "all") && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setSelectedCategory("all");
                        }}
                        className="mt-3 rounded-xl border border-[var(--ll-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredCatalog.map((tool) => (
                      <article
                        key={tool._id}
                        className="flex flex-col justify-between rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="rounded-full bg-[var(--ll-surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ll-ink-muted)]">
                              {CATEGORY_LABELS[tool.category as ToolCategory]}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                tool.status === "available"
                                  ? "bg-[var(--ll-pine-soft)] text-[var(--ll-pine)]"
                                  : "bg-[var(--ll-amber-soft)] text-[var(--ll-amber)]"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  tool.status === "available"
                                    ? "bg-[var(--ll-pine)]"
                                    : "bg-[var(--ll-amber)]"
                                }`}
                              />
                              {tool.status === "available" ? "Available" : "On loan"}
                            </span>
                          </div>

                          <h3 className="mt-3 text-base font-semibold text-[var(--ll-ink)]">
                            {tool.name}
                          </h3>
                          <p className="mt-1.5 text-sm leading-relaxed text-[var(--ll-ink-muted)]">
                            {tool.description}
                          </p>
                        </div>

                        <div className="mt-5 border-t border-[var(--ll-border)] pt-3.5">
                          <div className="flex items-center justify-between text-xs text-[var(--ll-ink-muted)]">
                            <span className="inline-flex items-center gap-1 font-medium text-[var(--ll-ink)]">
                              {tool.isOwnTool ? "Listed by you" : tool.ownerDisplayName}
                              {tool.ownerIsTrusted && (
                                <BadgeCheck
                                  className="h-3.5 w-3.5 text-[var(--ll-pine)]"
                                  aria-label="Trusted Lender"
                                />
                              )}
                            </span>
                            <span>
                              Condition:{" "}
                              {CONDITION_LABELS[tool.condition as ToolCondition]}
                            </span>
                          </div>

                          <div className="mt-3 flex items-center gap-2">
                            {!tool.isOwnTool ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setBorrowingTool({
                                    _id: tool._id,
                                    name: tool.name,
                                    ownerDisplayName: tool.ownerDisplayName,
                                  })
                                }
                                className="flex-1 rounded-xl bg-[var(--ll-pine)] px-3 py-2 text-xs font-medium text-white transition hover:bg-[var(--ll-pine-hover)]"
                              >
                                {tool.status === "available"
                                  ? "Request to borrow"
                                  : "Request future dates"}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingTool({
                                    _id: tool._id,
                                    values: {
                                      name: tool.name,
                                      category: tool.category as ToolCategory,
                                      condition: tool.condition as ToolCondition,
                                      description: tool.description,
                                    },
                                  })
                                }
                                className="flex-1 rounded-xl border border-[var(--ll-border-strong)] px-3 py-2 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                              >
                                Edit my tool
                              </button>
                            )}

                            {tool.canDelete && (isAdmin || tool.isOwnTool) && (
                              <button
                                type="button"
                                disabled={
                                  busyId === tool._id ||
                                  (tool.status === "loaned" && !isAdmin)
                                }
                                aria-label={
                                  isAdmin && !tool.isOwnTool
                                    ? `Remove ${tool.name} (Admin)`
                                    : `Delete ${tool.name}`
                                }
                                title={
                                  tool.status === "loaned" && !isAdmin
                                    ? "Mark the active loan as returned before deleting"
                                    : isAdmin && !tool.isOwnTool
                                      ? "Remove listing (Admin)"
                                      : "Delete listing"
                                }
                                onClick={() =>
                                  setDeletingTool({
                                    _id: tool._id,
                                    name: tool.name,
                                    isAdminAction: Boolean(isAdmin && !tool.isOwnTool),
                                    isLoaned: tool.status === "loaned",
                                    okMessage: `Removed "${tool.name}".`,
                                  })
                                }
                                className="rounded-xl border border-[var(--ll-border)] p-2 text-[var(--ll-ink-muted)] transition hover:border-[var(--ll-crimson)]/40 hover:bg-[var(--ll-crimson-soft)] hover:text-[var(--ll-crimson)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-[var(--ll-border)] disabled:hover:bg-transparent disabled:hover:text-[var(--ll-ink-muted)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* VIEW 2: MY LISTINGS */}
            {tab === "listings" && (
              <section className="mt-6">
                {myListings === undefined ? (
                  <p className="text-sm text-[var(--ll-ink-muted)]">Loading...</p>
                ) : myListings.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface)] p-10 text-center">
                    <p className="text-sm font-medium text-[var(--ll-ink)]">
                      You haven&apos;t listed any tools yet
                    </p>
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ll-pine)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--ll-pine-hover)]"
                    >
                      <Plus className="h-4 w-4" />
                      List your first tool
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {myListings.map((tool) => (
                      <div
                        key={tool._id}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--ll-ink)]">
                              {tool.name}
                            </h3>
                            <span className="rounded-full bg-[var(--ll-surface-muted)] px-2.5 py-0.5 text-xs text-[var(--ll-ink-muted)]">
                              {CATEGORY_LABELS[tool.category as ToolCategory]}
                            </span>
                            <span className="rounded-full bg-[var(--ll-surface-muted)] px-2.5 py-0.5 text-xs text-[var(--ll-ink-muted)]">
                              {CONDITION_LABELS[tool.condition as ToolCondition]}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                tool.status === "available"
                                  ? "bg-[var(--ll-pine-soft)] text-[var(--ll-pine)]"
                                  : "bg-[var(--ll-amber-soft)] text-[var(--ll-amber)]"
                              }`}
                            >
                              {tool.status === "available" ? "Available" : "On loan"}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-[var(--ll-ink-muted)]">
                            {tool.description}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTool({
                                _id: tool._id,
                                values: {
                                  name: tool.name,
                                  category: tool.category as ToolCategory,
                                  condition: tool.condition as ToolCondition,
                                  description: tool.description,
                                },
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ll-border-strong)] px-3 py-2 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={
                              busyId === tool._id ||
                              (tool.status === "loaned" && !isAdmin)
                            }
                            title={
                              tool.status === "loaned" && !isAdmin
                                ? "Mark the active loan as returned before deleting"
                                : "Delete listing"
                            }
                            onClick={() =>
                              setDeletingTool({
                                _id: tool._id,
                                name: tool.name,
                                isAdminAction: false,
                                isLoaned: tool.status === "loaned",
                                okMessage: `Deleted "${tool.name}".`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ll-border)] px-3 py-2 text-xs font-medium text-[var(--ll-crimson)] hover:bg-[var(--ll-crimson-soft)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* VIEW 3: MY REQUESTS */}
            {tab === "requests" && (
              <section className="mt-6 space-y-3">
                {myRequests === undefined ? (
                  <p className="text-sm text-[var(--ll-ink-muted)]">Loading...</p>
                ) : myRequests.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface)] p-10 text-center text-sm text-[var(--ll-ink-muted)]">
                    No borrow requests sent yet. Browse tools to reserve what you need.
                  </div>
                ) : (
                  myRequests.map((loan) => (
                    <article
                      key={loan._id}
                      className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--ll-ink)]">
                              {loan.toolName}
                            </h3>
                            <LoanStatusPill
                              status={loan.status as LoanStatus}
                              isOverdue={loan.isOverdue}
                            />
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ll-ink-muted)]">
                            <span className="inline-flex items-center gap-1 font-mono font-mono-num">
                              <Calendar className="h-3.5 w-3.5" />
                              {formatDateRange(loan.startDate, loan.endDate)}
                            </span>
                            <span>
                              Lender: {loan.ownerDisplayName}
                              {loan.ownerIsTrusted ? " (Trusted)" : ""}
                            </span>
                            {loan.reminderCount > 0 && (
                              <span className="text-[var(--ll-amber)]">
                                {loan.reminderCount} reminder
                                {loan.reminderCount === 1 ? "" : "s"} sent
                              </span>
                            )}
                          </p>
                          {loan.note && (
                            <p className="mt-2 text-xs text-[var(--ll-ink-muted)]">
                              Note: &ldquo;{loan.note}&rdquo;
                            </p>
                          )}
                        </div>

                        {loan.status === "requested" && (
                          <button
                            type="button"
                            disabled={busyId === loan._id}
                            onClick={() =>
                              void runAction(
                                loan._id,
                                async () => {
                                  await cancelRequest({ loanId: loan._id });
                                },
                                "Borrow request cancelled."
                              )
                            }
                            className="shrink-0 rounded-xl border border-[var(--ll-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                          >
                            Cancel request
                          </button>
                        )}
                      </div>

                      <AutomationTimeline
                        events={loan.recentAutomation as AutomationEventSummary[]}
                      />
                    </article>
                  ))
                )}
              </section>
            )}

            {/* VIEW 4: INCOMING REQUESTS */}
            {tab === "incoming" && (
              <section className="mt-6 space-y-3">
                {incoming === undefined ? (
                  <p className="text-sm text-[var(--ll-ink-muted)]">Loading...</p>
                ) : incoming.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface)] p-10 text-center text-sm text-[var(--ll-ink-muted)]">
                    No neighbors have requested your tools yet.
                  </div>
                ) : (
                  incoming.map((loan) => (
                    <article
                      key={loan._id}
                      className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--ll-ink)]">
                              {loan.toolName}
                            </h3>
                            <LoanStatusPill
                              status={loan.status as LoanStatus}
                              isOverdue={loan.isOverdue}
                            />
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ll-ink-muted)]">
                            <span>Requested by {loan.borrowerDisplayName}</span>
                            <span className="inline-flex items-center gap-1 font-mono font-mono-num">
                              <Calendar className="h-3.5 w-3.5" />
                              {formatDateRange(loan.startDate, loan.endDate)}
                            </span>
                          </p>
                          {loan.note && (
                            <p className="mt-2 text-xs text-[var(--ll-ink-muted)]">
                              &ldquo;{loan.note}&rdquo;
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {loan.status === "requested" && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === loan._id}
                                onClick={() =>
                                  void runAction(
                                    loan._id,
                                    async () => {
                                      await decideLoan({
                                        loanId: loan._id,
                                        decision: "approved",
                                      });
                                    },
                                    "Request approved. Borrower notification queued."
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-xl bg-[var(--ll-pine)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--ll-pine-hover)]"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId === loan._id}
                                onClick={() =>
                                  void runAction(
                                    loan._id,
                                    async () => {
                                      await decideLoan({
                                        loanId: loan._id,
                                        decision: "declined",
                                      });
                                    },
                                    "Request declined."
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-[var(--ll-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                              >
                                <X className="h-3.5 w-3.5" />
                                Decline
                              </button>
                            </>
                          )}
                          {loan.status === "approved" && (
                            <button
                              type="button"
                              disabled={busyId === loan._id}
                              onClick={() =>
                                void runAction(
                                  loan._id,
                                  async () => {
                                    await markReturned({ loanId: loan._id });
                                  },
                                  "Marked as returned — tool is available again."
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ll-ink)] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              Mark returned
                            </button>
                          )}
                        </div>
                      </div>

                      <AutomationTimeline
                        events={loan.recentAutomation as AutomationEventSummary[]}
                      />
                    </article>
                  ))
                )}
              </section>
            )}

            {/* VIEW 5: ADMIN CONSOLE (strictly server-enforced!) */}
            {tab === "admin" && isAdmin && (
              <section className="mt-6 space-y-8">
                <div>
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ll-ink-muted)]">
                    Neighbors &amp; Trusted Lenders
                  </h2>
                  <div className="mt-3 overflow-x-auto rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-muted)]/60 text-xs text-[var(--ll-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Neighbor</th>
                          <th className="px-4 py-3 font-medium">Role</th>
                          <th className="px-4 py-3 font-medium">Listings</th>
                          <th className="px-4 py-3 font-medium">Trust status</th>
                          <th className="px-4 py-3 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ll-border)]">
                        {(adminUsers ?? []).map((u) => (
                          <tr key={u._id}>
                            <td className="px-4 py-3 font-medium text-[var(--ll-ink)]">
                              {u.displayName}
                            </td>
                            <td className="px-4 py-3 text-xs uppercase text-[var(--ll-ink-muted)]">
                              {u.role}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-mono-num">
                              {u.activeListings}
                            </td>
                            <td className="px-4 py-3">
                              {u.isTrustedLender ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ll-pine-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ll-pine)]">
                                  <BadgeCheck className="h-3.5 w-3.5" />
                                  Trusted Lender
                                </span>
                              ) : (
                                <span className="text-xs text-[var(--ll-ink-muted)]">
                                  Standard
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                disabled={busyId === u._id}
                                onClick={() =>
                                  void runAction(
                                    u._id,
                                    async () => {
                                      await setTrustedLender({
                                        userId: u._id,
                                        isTrustedLender: !u.isTrustedLender,
                                      });
                                    },
                                    u.isTrustedLender
                                      ? `Removed Trusted Lender badge from ${u.displayName}.`
                                      : `Marked ${u.displayName} as Trusted Lender.`
                                  )
                                }
                                className="rounded-lg border border-[var(--ll-border-strong)] px-3 py-1 text-xs font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-muted)]"
                              >
                                {u.isTrustedLender ? "Revoke badge" : "Mark Trusted"}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ll-ink-muted)]">
                    All neighborhood loans ({adminLoans?.length ?? 0})
                  </h2>
                  <div className="mt-3 overflow-x-auto rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-muted)]/60 text-xs text-[var(--ll-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Tool</th>
                          <th className="px-4 py-3 font-medium">Owner</th>
                          <th className="px-4 py-3 font-medium">Borrower</th>
                          <th className="px-4 py-3 font-medium">Dates</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium">Reminders</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ll-border)]">
                        {(adminLoans ?? []).map((l) => (
                          <tr key={l._id}>
                            <td className="px-4 py-3 font-medium text-[var(--ll-ink)]">
                              {l.toolName}
                            </td>
                            <td className="px-4 py-3 text-xs text-[var(--ll-ink-muted)]">
                              {l.ownerDisplayName}
                            </td>
                            <td className="px-4 py-3 text-xs text-[var(--ll-ink-muted)]">
                              {l.borrowerDisplayName}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-mono-num text-[var(--ll-ink-muted)]">
                              {formatDateRange(l.startDate, l.endDate)}
                            </td>
                            <td className="px-4 py-3">
                              <LoanStatusPill
                                status={l.status as LoanStatus}
                                isOverdue={l.isOverdue}
                              />
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-mono-num">
                              {l.reminderCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ll-ink-muted)]">
                    Recent n8n automation log (latest 30)
                  </h2>
                  <div className="mt-3 overflow-x-auto rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-muted)]/60 text-[var(--ll-ink-muted)]">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Workflow</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Summary</th>
                          <th className="px-4 py-2.5 font-medium">Idempotency key</th>
                          <th className="px-4 py-2.5 text-right font-medium">When</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ll-border)]">
                        {(adminEvents ?? []).map((ev) => (
                          <tr key={ev._id}>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ll-ink)]">
                              {ev.workflowName}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`rounded-full px-2 py-0.5 font-medium ${
                                  ev.status === "sent"
                                    ? "bg-[var(--ll-pine-soft)] text-[var(--ll-pine)]"
                                    : ev.status === "failed"
                                      ? "bg-[var(--ll-crimson-soft)] text-[var(--ll-crimson)]"
                                      : "bg-[var(--ll-surface-muted)] text-[var(--ll-ink-muted)]"
                                }`}
                              >
                                {ev.status}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-[var(--ll-ink-muted)]">
                              {ev.summary}
                              {ev.errorMessage && (
                                <span className="block text-[var(--ll-crimson)]">
                                  {ev.errorMessage}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--ll-ink-muted)]">
                              {ev.idempotencyKey}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-mono-num text-[var(--ll-ink-muted)]">
                              {formatRelativeTime(ev.updatedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {createOpen && (
        <ToolFormModal
          mode="create"
          onClose={() => setCreateOpen(false)}
          onSubmit={async (values) => {
            await createTool(values);
            notify("ok", `Listed "${values.name}".`);
          }}
        />
      )}

      {editingTool && (
        <ToolFormModal
          mode="edit"
          initial={editingTool.values}
          onClose={() => setEditingTool(null)}
          onSubmit={async (values) => {
            await updateTool({ toolId: editingTool._id, ...values });
            notify("ok", `Updated "${values.name}".`);
          }}
        />
      )}

      {borrowingTool && (
        <BorrowModal
          toolName={borrowingTool.name}
          ownerDisplayName={borrowingTool.ownerDisplayName}
          onClose={() => setBorrowingTool(null)}
          onSubmit={async (values) => {
            await requestLoan({ toolId: borrowingTool._id, ...values });
            notify("ok", `Borrow request sent for "${borrowingTool.name}".`);
            setTab("requests");
          }}
        />
      )}

      {deletingTool && (
        <ConfirmDeleteModal
          toolName={deletingTool.name}
          isAdminAction={deletingTool.isAdminAction}
          isLoaned={deletingTool.isLoaned}
          onClose={() => setDeletingTool(null)}
          onConfirm={async () => {
            await runAction(
              deletingTool._id,
              async () => {
                await removeTool({ toolId: deletingTool._id });
              },
              deletingTool.okMessage
            );
          }}
        />
      )}
    </div>
  );
}
