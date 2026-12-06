"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useMemo, type ReactNode } from "react";
import { isClerkConfigured, isConvexConfigured } from "@/lib/constants";

function ConvexBridge({ children }: { children: ReactNode }) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const client = useMemo(() => new ConvexReactClient(convexUrl), [convexUrl]);

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const ready = isClerkConfigured() && isConvexConfigured();
  if (!ready) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      appearance={{
        variables: {
          colorPrimary: "#1E4D3B",
          colorBackground: "#FFFFFF",
          colorForeground: "#181A18",
          borderRadius: "0.625rem",
        },
      }}
    >
      <ConvexBridge>{children}</ConvexBridge>
    </ClerkProvider>
  );
}
