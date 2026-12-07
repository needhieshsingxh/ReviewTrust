"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { returnPath, useAccount } from "@/context/AccountContext";
import { errorMessage } from "@/lib/api";
import { authenticate, startGoogleLogin } from "@/lib/auth";
import { buttonStyles } from "@/components/ui/Button";
import { FieldLabel, Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";

function Form({ register }: { register: boolean }) {
  const query = useSearchParams();
  const router = useRouter();
  const { user, googleEnabled, signedIn } = useAccount();
  const next = returnPath(query.get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleError = query.get("google");
  const googleMessage =
    googleError === "existing"
      ? "This email is already registered. Sign in with your original method."
      : googleError
        ? "Google sign-in could not be completed. Try again."
        : null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const { user: account } = await authenticate(
        String(form.get("email")),
        String(form.get("password")),
        register ? String(form.get("name")) : undefined,
      );
      signedIn(account);
      router.replace(next);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  async function google() {
    setPending(true);
    setError(null);
    try {
      await startGoogleLogin(next);
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  return (
    <section className="mx-auto my-10 w-[calc(100%-2rem)] max-w-md rounded-xl border border-border bg-surface p-6 sm:my-16 sm:p-8">
      <div className="mb-6 space-y-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-white">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {register ? "Create your account" : "Sign in to ReviewTrust"}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {register
            ? "Save your analyses and access them from any signed-in device."
            : "Open your private analyses and reports."}
        </p>
      </div>

      {(error || googleMessage) && (
        <Alert tone="negative" className="mb-4">
          {error || googleMessage}
        </Alert>
      )}

      {user ? (
        <Link href={next} className={buttonStyles({ variant: "primary", fullWidth: true })}>
          Continue to your account
        </Link>
      ) : (
        <>
          <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
            {register && (
              <FieldLabel label="Name">
                <Input name="name" autoComplete="name" required maxLength={80} placeholder="Your full name…" />
              </FieldLabel>
            )}
            <FieldLabel label="Email">
              <Input
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                maxLength={254}
                placeholder="you@example.com…"
              />
            </FieldLabel>
            <FieldLabel
              label="Password"
              hint={register ? "Use at least 12 characters." : undefined}
            >
              <Input
                name="password"
                type="password"
                required
                minLength={register ? 12 : 1}
                maxLength={256}
                autoComplete={register ? "new-password" : "current-password"}
              />
            </FieldLabel>
            <button
              type="submit"
              disabled={pending}
              className={buttonStyles({ variant: "primary", size: "lg", fullWidth: true })}
            >
              {register ? "Create account" : "Sign in"}
            </button>
          </form>

          {googleEnabled && (
            <>
              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
                <span>or</span>
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
              </div>
              <button
                type="button"
                onClick={() => void google()}
                disabled={pending}
                className={buttonStyles({ variant: "secondary", size: "lg", fullWidth: true })}
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.98h5.3c-.23 1.4-1.6 4.1-5.3 4.1-3.19 0-5.79-2.64-5.79-5.9s2.6-5.9 5.79-5.9c1.82 0 3.03.77 3.72 1.43l2.54-2.46C16.82 3.84 14.7 3 12.18 3 7.1 3 3 7.1 3 12.28s4.1 9.28 9.18 9.28c5.3 0 8.81-3.72 8.81-8.97 0-.6-.06-1.06-.16-1.49Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </>
          )}

          <p className="mt-5 text-center text-xs text-muted-foreground">
            {register ? "Already have an account? " : "New to ReviewTrust? "}
            <Link
              className="font-semibold text-primary-text hover:underline"
              href={{ pathname: register ? "/login" : "/register", query: { next } }}
            >
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

export default function AccountForm({ register = false }: { register?: boolean }) {
  return (
    <Suspense
      fallback={
        <p className="mx-auto max-w-md px-4 py-12 text-center text-sm text-muted-foreground">
          Loading account form…
        </p>
      }
    >
      <Form register={register} />
    </Suspense>
  );
}
