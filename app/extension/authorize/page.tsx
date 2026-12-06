"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { useAccount } from "@/context/AccountContext";
import { request, errorMessage } from "@/lib/api";

const EXTENSION_REDIRECT = "https://jnidcblgjlgpekhpjgeljhfnifikjagd.chromiumapp.org/";

function AuthorizationApproval() {
  const search = useSearchParams();
  const { user } = useAccount();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const challenge = search.get("code_challenge") || "";
  const state = search.get("state") || "";
  const redirectUri = search.get("redirect_uri") || "";
  const validRequest = /^[A-Za-z0-9_-]{43}$/.test(challenge)
    && /^[A-Za-z0-9_-]{43}$/.test(state)
    && redirectUri === EXTENSION_REDIRECT;

  async function approve() {
    if (!validRequest || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await request("auth/extension/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code_challenge: challenge, redirect_uri: redirectUri }),
      }, false);
      const { code } = await response.json();
      const callback = new URL(redirectUri);
      callback.searchParams.set("code", code);
      callback.searchParams.set("state", state);
      window.location.assign(callback.href);
    } catch (failure) {
      setError(errorMessage(failure));
      setPending(false);
    }
  }

  return (
    <section className="mx-auto my-12 max-w-lg space-y-5 rounded-xl border border-border bg-card p-6 shadow-sm sm:my-16 sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold text-muted-foreground">ReviewTrust Browser Extension</p>
          <h1 className="text-xl font-bold">Approve account access</h1>
        </div>
      </div>
      {!validRequest ? (
        <p role="alert" className="rounded-md border border-rose-300 p-3 text-sm text-rose-700 dark:text-rose-300">
          This authorization request is invalid or does not belong to the official ReviewTrust extension.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {user?.name ? `Signed in as ${user.name}.` : "Use your existing ReviewTrust account."}
            {" "}The extension can check supported marketplace availability, start an analysis after you click Analyze,
            and open reports saved to your account.
          </p>
          <div className="rounded-lg border border-border bg-background p-4">
            <h2 className="font-semibold">Access requested</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Check whether a supported product URL can be analyzed.</li>
              <li>Start and view the status of analyses you explicitly request.</li>
              <li>Open your saved analysis reports and history.</li>
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              This grants access to your ReviewTrust account. You can revoke the extension session by signing out in its popup.
            </p>
          </div>
          {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          <button type="button" onClick={() => void approve()} disabled={pending}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {pending ? "Connecting extension…" : "Approve and connect"}
          </button>
        </>
      )}
    </section>
  );
}

export default function ExtensionAuthorizationPage() {
  return <Suspense fallback={<p role="status" className="mx-auto max-w-lg px-4 py-16 text-center">Checking authorization…</p>}>
    <AuthorizationApproval />
  </Suspense>;
}
