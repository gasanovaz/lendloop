import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { isClerkConfigured } from "@/lib/constants";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-8">
        <Link href="/">
          <Logo />
        </Link>
      </div>
      {isClerkConfigured() ? (
        <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
      ) : (
        <div className="max-w-md rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 text-center text-sm text-[var(--ll-ink-muted)]">
          Configure Clerk keys in <code className="font-mono">.env.local</code> to
          enable sign-in.{" "}
          <Link href="/" className="font-medium text-[var(--ll-pine)] underline">
            Return home
          </Link>
        </div>
      )}
    </main>
  );
}
