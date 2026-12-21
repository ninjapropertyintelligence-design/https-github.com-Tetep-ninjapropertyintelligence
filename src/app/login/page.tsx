"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";

const DEMO_ACCOUNTS = [
  { email: "owner@demo.com", label: "Owner — Executive dashboard" },
  { email: "portfolioadmin@demo.com", label: "Portfolio Admin — Operations" },
  {
    email: "regionalmanager@demo.com",
    label: "Regional Manager — Midwest only",
  },
  {
    email: "facilitiesmanager@demo.com",
    label: "Facilities Manager — Store #1052",
  },
  { email: "inspector@demo.com", label: "Inspector — Store #1052" },
  { email: "technician@demo.com", label: "Technician — Store #1052" },
  { email: "vendor@demo.com", label: "Vendor — ABC Roofing" },
  { email: "viewer@demo.com", label: "Viewer — read-only" },
  {
    email: "platformadmin@demo.com",
    label: "Platform Admin — internal console",
  },
];

/**
 * The demo logins are a development and test convenience. They are shown, and
 * the form pre-filled with one, only when the build sets
 * NEXT_PUBLIC_SHOW_DEMO_LOGINS=1. A real deployment never sets it: advertising
 * a password on the sign-in page of a live product is an open door.
 */
const SHOW_DEMO_LOGINS = process.env.NEXT_PUBLIC_SHOW_DEMO_LOGINS === "1";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(SHOW_DEMO_LOGINS ? "owner@demo.com" : "");
  const [password, setPassword] = useState(
    SHOW_DEMO_LOGINS ? "password123" : "",
  );
  const [mfaCode, setMfaCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    // Sent on every attempt; the server ignores it unless the account has a
    // second factor, so the form needs no prior knowledge of which do.
    const result = await signIn("credentials", {
      email,
      password,
      mfaCode,
      redirect: false,
    });
    setLoading(false);

    if (result?.error) {
      // `code` comes from the CredentialsSignin subclass thrown in auth.ts.
      switch (result.code) {
        case "mfa_required":
          setNeedsMfa(true);
          setError(null);
          return;
        case "mfa_invalid":
          setNeedsMfa(true);
          setError(
            "That authentication code is not valid. Try the next one your app shows.",
          );
          return;
        case "too_many_attempts":
          setError(
            "Too many sign-in attempts. Wait a few minutes and try again.",
          );
          return;
        default:
          setError("Invalid email or password.");
          return;
      }
    }

    router.push(params.get("callbackUrl") ?? "/dashboard");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-lg font-semibold text-foreground">
            Property Intelligence Platform
          </h1>
          <p className="mt-1 text-sm text-muted">
            Sign in to your organization
          </p>
        </div>
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-border bg-surface p-6 shadow-sm"
        >
          <label className="block text-xs font-medium text-muted">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 mb-4 w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand"
          />
          <label className="block text-xs font-medium text-muted">
            Password
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 mb-4 w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:border-brand"
          />
          {needsMfa ? (
            <>
              <label className="block text-xs font-medium text-muted">
                Authentication code
              </label>
              <input
                autoFocus
                inputMode="text"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="000000"
                className="mt-1 mb-1 w-full rounded-lg border border-border px-3 py-2 font-mono text-sm outline-none focus:border-brand"
              />
              <p className="mb-4 text-xs text-muted">
                From your authenticator app, or one of your recovery codes.
              </p>
            </>
          ) : null}
          {error ? (
            <p className="mb-3 text-sm text-[var(--band-critical)]">{error}</p>
          ) : null}
          <Button type="submit" disabled={loading} className="w-full">
            {loading
              ? "Signing in..."
              : needsMfa
                ? "Verify and sign in"
                : "Sign in"}
          </Button>
          <p className="mt-3 text-center text-sm">
            <Link
              href="/forgot-password"
              className="text-muted hover:text-foreground"
            >
              Forgot password?
            </Link>
          </p>
        </form>

        {SHOW_DEMO_LOGINS ? (
          <div className="mt-6 rounded-xl border border-dashed border-border p-4">
            <p className="mb-2 text-xs font-medium text-muted">
              Demo accounts (password: password123)
            </p>
            <div className="flex flex-col gap-1">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => setEmail(acct.email)}
                  className="rounded-md px-2 py-1 text-left text-xs text-muted hover:bg-zinc-50 hover:text-foreground"
                >
                  <span className="font-mono">{acct.email}</span> — {acct.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
