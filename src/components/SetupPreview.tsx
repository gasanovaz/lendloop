"use client";

import { ArrowRight, Lock, Terminal } from "lucide-react";
import { Logo } from "./Logo";

const SAMPLE_PUBLIC_TOOLS = [
  { id: "sample-1", name: "DeWalt 20V Cordless Hammer Drill", category: "Power Tools" },
  { id: "sample-2", name: "Fiskars Telescopic Tree Pruner", category: "Garden" },
  { id: "sample-3", name: "KitchenAid Artisan Stand Mixer", category: "Kitchen" },
  { id: "sample-4", name: "Torque Wrench 3/8-Inch Drive", category: "Automotive" },
  { id: "sample-5", name: "Fluke Digital Multimeter", category: "Electronics" },
  { id: "sample-6", name: "Camp Chef 2-Burner Propane Stove", category: "Camping" },
];

/**
 * Shown only when Clerk / Convex keys have not yet been copied into `.env.local`.
 * Allows reviewers to inspect the layout and run `npm run build` without real secrets.
 */
export function SetupPreview() {
  const showSample = process.env.NEXT_PUBLIC_ENABLE_LOCAL_PREVIEW === "true";

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-[var(--ll-border)] bg-[var(--ll-bg)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <a
            href="#local-setup"
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--ll-pine)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--ll-pine-hover)]"
          >
            Sign in to lend or borrow
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <section className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3 py-1 text-xs font-medium text-[var(--ll-ink-muted)]">
            <Lock className="h-3 w-3 text-[var(--ll-pine)]" />
            Owner details remain hidden until sign-in
          </p>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-[var(--ll-ink)] sm:text-5xl sm:leading-[1.08]">
            Borrow what you need.
            <br />
            Lend what you don&apos;t.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--ll-ink-muted)]">
            Neighborhood tool-lending board powered by Next.js App Router, Clerk
            authentication, Convex RBAC functions, and HMAC-signed n8n workflows.
          </p>
        </section>

        <section
          id="local-setup"
          className="mt-10 rounded-2xl border border-[var(--ll-amber)]/35 bg-[var(--ll-amber-soft)]/70 p-6"
        >
          <div className="flex items-start gap-3">
            <Terminal className="mt-0.5 h-5 w-5 shrink-0 text-[var(--ll-amber)]" />
            <div className="text-sm text-[var(--ll-ink)]">
              <p className="font-semibold">
                Connect Clerk &amp; Convex to activate authentication and live data
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ll-ink-muted)]">
                Copy <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">.env.example</code>{" "}
                to <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">.env.local</code>,
                set <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code>,{" "}
                <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">CLERK_SECRET_KEY</code>, and{" "}
                <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">NEXT_PUBLIC_CONVEX_URL</code>,
                then run <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">npx convex dev</code>.
                See <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">README.md</code> for Docker n8n setup.
              </p>
            </div>
          </div>
        </section>

        {showSample && (
          <section className="mt-12">
            <div className="mb-4 flex items-baseline justify-between border-b border-[var(--ll-border)] pb-2.5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ll-ink-muted)]">
                Public catalog preview (static sample — name &amp; category only)
              </h2>
              <span className="font-mono text-xs text-[var(--ll-ink-muted)]">
                {SAMPLE_PUBLIC_TOOLS.length} items
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SAMPLE_PUBLIC_TOOLS.map((tool) => (
                <li
                  key={tool.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5"
                >
                  <p className="text-[15px] font-medium text-[var(--ll-ink)]">
                    {tool.name}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="rounded-full bg-[var(--ll-surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--ll-ink-muted)]">
                      {tool.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ll-pine)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--ll-pine)]" />
                      Available
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="border-t border-[var(--ll-border)] py-6 text-center text-xs text-[var(--ll-ink-muted)]">
        LendLoop · Borrow what you need. Lend what you don&apos;t.
      </footer>
    </div>
  );
}
