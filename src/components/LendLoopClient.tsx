"use client";

import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import { isFullStackConfigured } from "@/lib/constants";
import { Dashboard } from "./Dashboard";
import { PublicCatalog } from "./PublicCatalog";
import { SetupPreview } from "./SetupPreview";

export function LendLoopClient() {
  if (!isFullStackConfigured()) {
    return <SetupPreview />;
  }

  return (
    <>
      <AuthLoading>
        <div className="flex min-h-screen items-center justify-center text-sm text-[var(--ll-ink-muted)]">
          Loading LendLoop...
        </div>
      </AuthLoading>
      <Unauthenticated>
        <PublicCatalog />
      </Unauthenticated>
      <Authenticated>
        <Dashboard />
      </Authenticated>
    </>
  );
}
