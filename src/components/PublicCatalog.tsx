"use client";

import { SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ArrowRight, Lock, Wrench } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { ToolCategory } from "@convex/lib/domain";
import { CATEGORY_LABELS } from "@/lib/constants";
import { Logo } from "./Logo";

/**
 * Unauthenticated landing page.
 * Data minimization: renders STRICTLY tool `name` and `category` from
 * `api.tools.listPublicAvailable` — zero owner details ever leave the server.
 */
export function PublicCatalog() {
  const tools = useQuery(api.tools.listPublicAvailable);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--ll-border)] bg-[var(--ll-bg)]/95">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <SignInButton mode="modal">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ll-pine)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--ll-pine-hover)]"
            >
              Sign in to lend or borrow
              <ArrowRight className="h-4 w-4" />
            </button>
          </SignInButton>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <section className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3 py-1 text-xs font-medium text-[var(--ll-ink-muted)]">
            <Lock className="h-3 w-3 text-[var(--ll-pine)]" />
            Owner details remain hidden until you sign in
          </p>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-[var(--ll-ink)] sm:text-5xl sm:leading-[1.08]">
            Borrow what you need.
            <br />
            Lend what you don&apos;t.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--ll-ink-muted)]">
            A calm neighborhood tool-lending board with role-based access control
            and automated pickup &amp; return reminders.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <SignInButton mode="modal">
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--ll-pine)] px-5 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--ll-pine-hover)]"
              >
                Sign in to lend or borrow
                <ArrowRight className="h-4 w-4" />
              </button>
            </SignInButton>
            <span className="text-xs text-[var(--ll-ink-muted)]">
              Read-only public catalog · name &amp; category only
            </span>
          </div>
        </section>

        <section className="mt-14" aria-labelledby="public-catalog-heading">
          <div className="mb-5 flex items-baseline justify-between border-b border-[var(--ll-border)] pb-3">
            <h2
              id="public-catalog-heading"
              className="text-sm font-semibold uppercase tracking-wider text-[var(--ll-ink-muted)]"
            >
              Currently available tools
            </h2>
            {tools !== undefined && (
              <span className="font-mono text-xs font-mono-num text-[var(--ll-ink-muted)]">
                {tools.length} available
              </span>
            )}
          </div>

          {tools === undefined ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]"
                />
              ))}
            </div>
          ) : tools.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface)] p-10 text-center">
              <Wrench className="mx-auto h-6 w-6 text-[var(--ll-ink-muted)]" />
              <p className="mt-3 text-sm font-medium text-[var(--ll-ink)]">
                No available tools listed yet
              </p>
              <p className="mt-1 text-xs text-[var(--ll-ink-muted)]">
                Sign in to list the first tool in your neighborhood.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => (
                <li
                  key={tool._id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 transition hover:border-[var(--ll-border-strong)]"
                >
                  <p className="text-[15px] font-medium text-[var(--ll-ink)]">
                    {tool.name}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="inline-flex rounded-full bg-[var(--ll-surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--ll-ink-muted)]">
                      {CATEGORY_LABELS[tool.category as ToolCategory] ?? tool.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ll-pine)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--ll-pine)]" />
                      Available
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <footer className="border-t border-[var(--ll-border)] py-6 text-center text-xs text-[var(--ll-ink-muted)]">
        LendLoop · Borrow what you need. Lend what you don&apos;t.
      </footer>
    </div>
  );
}
