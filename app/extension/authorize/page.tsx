"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ShieldCheck } from "lucide-react";
import { useAccount } from "@/context/AccountContext";
import { request, errorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { buttonStyles } from "@/components/ui/Button";

const EXTENSION_REDIRECT = "https://jnidcblgjlgpekhpjgeljhfnifikjagd.chromiumapp.org/";

function AuthorizationApproval() {
  const search = useSearchParams();
  const { user } = useAccount();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const challenge = search.get("code_challenge") || "";
  const state = search.get("state") || "";
  const redirectUri = search.get("redirect_uri") || "";
  const validRequest =
    /^[A-Za-z0-9_-]{43}$/.test(challenge) &&
    /^[A-Za-z0-9_-]{43}$/.test(state) &&
    redirectUri === EXTENSION_REDIRECT;

  async function approve() {
    if (!validRequest || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await request(
        "auth/extension/code",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code_challenge: challenge, redirect_uri: redirectUri }),
        },
        false,
      );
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
    <Card className="mx-auto my-12 w-[calc(100%-2rem)] max-w-lg space-y-5 p-6 sm:my-16 sm:p-8">
      <div className="flex items-center gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">ReviewTrust Browser Extension</p>
          <h1 className="text-lg font-semibold tracking-tight text-foreground">Approve account access</h1>
        </div>
      </div>

      {!validRequest ? (
        <Alert tone="negative">
          This authorization request is invalid or does not belong to the official ReviewTrust extension.
        </Alert>
      ) : (
        <>
          <div className="space-y-2">
            {user?.name && <Badge tone="neutral">Signed in as {user.name}</Badge>}
            <p className="text-sm leading-relaxed text-muted-foreground">
              {user?.name ? `Your signed-in account (${user.name}) is authorizing ` : "Your ReviewTrust account will allow "}
              the extension to check supported marketplace availability, start an analysis after you click Analyze, and
              open reports saved to your account.
            </p>
          </div>

          <div className="rounded-lg border border-border bg-background p-4 space-y-2.5">
            <h2 className="text-xs font-semibold text-foreground">Access requested</h2>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {[
                "Check whether a supported product URL can be analyzed.",
                "Start and view the status of analyses you explicitly request.",
                "Open your saved analysis reports and history.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-positive-text" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              This grants an 8-hour scoped token. You can revoke the extension session anytime by signing out in its popup.
            </p>
          </div>

          {error && <Alert tone="negative">{error}</Alert>}

          <button
            type="button"
            onClick={() => void approve()}
            disabled={pending}
            className={buttonStyles({ variant: "primary", size: "lg", fullWidth: true })}
          >
            {pending ? "Connecting extension…" : "Approve and connect"}
          </button>
        </>
      )}
    </Card>
  );
}

export default function ExtensionAuthorizationPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="mx-auto max-w-lg px-4 py-16 text-center text-sm text-muted-foreground">
          Checking authorization…
        </p>
      }
    >
      <AuthorizationApproval />
    </Suspense>
  );
}
