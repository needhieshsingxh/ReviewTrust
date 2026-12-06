"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { returnPath, useAccount } from "@/context/AccountContext";
import { errorMessage } from "@/lib/api";
import { authenticate, startGoogleLogin } from "@/lib/auth";

const input = "mt-1 block w-full min-h-11 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground";

function Form({ register }: { register: boolean }) {
  const query = useSearchParams();
  const router = useRouter();
  const { user, googleEnabled, signedIn } = useAccount();
  const next = returnPath(query.get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleError = query.get("google");
  const googleMessage = googleError === "existing"
    ? "This email is already registered. Sign in with your original method."
    : googleError ? "Google sign-in could not be completed. Try again." : null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const { user: account } = await authenticate(String(form.get("email")), String(form.get("password")),
        register ? String(form.get("name")) : undefined);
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
    <section className="mx-auto my-12 max-w-md rounded-lg border border-border bg-card p-6 shadow-sm sm:my-16 sm:p-8">
      <div className="mb-6 space-y-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{register ? "Create your account" : "Sign in to ReviewTrust"}</h1>
        <p className="text-sm text-muted-foreground">
          {register ? "Save your analyses and access them from any signed-in device." : "Open your private analyses and reports."}
        </p>
      </div>
      {(error || googleMessage) && <p role="alert" className="mb-4 text-sm text-rose-600 dark:text-rose-400">{error || googleMessage}</p>}
      {user ? (
        <Link href={next} className="font-semibold text-primary">Continue to your account</Link>
      ) : (
        <>
          <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
            {register && <label className="block text-sm font-medium">Name
              <input className={input} name="name" autoComplete="name" required maxLength={80} />
            </label>}
            <label className="block text-sm font-medium">Email
              <input className={input} name="email" type="email" autoComplete="username" required maxLength={254} />
            </label>
            <label className="block text-sm font-medium">Password
              <input className={input} name="password" type="password" required minLength={register ? 12 : 1} maxLength={256}
                autoComplete={register ? "new-password" : "current-password"} aria-describedby={register ? "password-hint" : undefined} />
            </label>
            {register && <p id="password-hint" className="text-xs text-muted-foreground">Use at least 12 characters.</p>}
            <button type="submit" disabled={pending}
              className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
              {register ? "Create account" : "Sign in"}
            </button>
          </form>
          {googleEnabled && <button type="button" onClick={() => void google()} disabled={pending}
            className="mt-3 w-full rounded-md border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted disabled:opacity-50">
            Continue with Google
          </button>}
          <p className="mt-5 text-sm text-muted-foreground">
            {register ? "Already have an account? " : "New to ReviewTrust? "}
            <Link className="font-semibold text-primary" href={{ pathname: register ? "/login" : "/register", query: { next } }}>
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

export default function AccountForm({ register = false }: { register?: boolean }) {
  return <Suspense fallback={<p className="mx-auto max-w-md py-12 text-sm text-muted-foreground">Loading account form…</p>}>
    <Form register={register} />
  </Suspense>;
}
