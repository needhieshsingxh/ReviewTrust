"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, LogOut, ShieldCheck, UserRound } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAccount } from "@/context/AccountContext";
import { errorMessage } from "@/lib/api";
import { claimBrowserHistory, legacyToken } from "@/lib/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { buttonStyles } from "@/components/ui/Button";

export default function ProfilePage() {
  const { user, signOut } = useAccount();
  const router = useRouter();
  const [hasLegacy, setHasLegacy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setHasLegacy(Boolean(legacyToken()));
  }, []);

  if (!user) return null;

  async function run(action: "import" | "logout") {
    setPending(true);
    setError("");
    try {
      if (action === "logout") {
        await signOut();
        router.replace("/login");
      } else {
        const { imported } = await claimBrowserHistory();
        setMessage(imported ? `Imported ${imported} ${imported === 1 ? "analysis" : "analyses"}.` : "This browser has no unclaimed history.");
        setHasLegacy(false);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setConfirm(false);
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Your profile</h1>
        <p className="text-sm text-muted-foreground">Account details and private analysis history.</p>
      </header>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-elevated text-primary-text">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <CardTitle>Account information</CardTitle>
              <CardDescription>Scoped to your private MongoDB analyses and exports.</CardDescription>
            </div>
          </div>
          <Badge tone="neutral">{user.method === "google" ? "Google OAuth" : "Email & password"}</Badge>
        </CardHeader>

        <CardContent className="space-y-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-background/60 p-3.5">
              <dt className="text-xs text-muted-foreground">Name</dt>
              <dd className="mt-1 break-words text-sm font-medium text-foreground">{user.name}</dd>
            </div>
            <div className="rounded-lg border border-border bg-background/60 p-3.5">
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="mt-1 break-words font-mono text-xs font-medium text-foreground sm:text-sm">{user.email}</dd>
            </div>
            <div className="rounded-lg border border-border bg-background/60 p-3.5">
              <dt className="text-xs text-muted-foreground">Sign-in method</dt>
              <dd className="mt-1 text-sm font-medium text-foreground">
                {user.method === "google" ? "Google" : "Email and password"}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-background/60 p-3.5">
              <dt className="text-xs text-muted-foreground">Member since</dt>
              <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">
                {new Date(user.createdAt).toLocaleDateString()}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2.5 border-t border-border pt-4">
            <Link href="/history" className={buttonStyles({ variant: "secondary", size: "md" })}>
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>View history</span>
            </Link>
            <button
              type="button"
              onClick={() => void run("logout")}
              disabled={pending}
              className={buttonStyles({ variant: "secondary", size: "md" })}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </CardContent>
      </Card>

      {hasLegacy && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary-text" aria-hidden="true" />
              <CardTitle>Import browser history</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Move analyses saved with this browser’s earlier access token to your account.
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirm(true)}
              className={buttonStyles({ variant: "primary", size: "sm" })}
            >
              Import to my account
            </button>
          </CardContent>
        </Card>
      )}

      {message && <Alert tone="positive">{message}</Alert>}
      {error && <Alert tone="negative">{error}</Alert>}

      {confirm && (
        <ConfirmDialog
          title="Import browser history?"
          description="Confirm that the previous analyses on this browser are yours. They will become private to this account."
          action="Import history"
          pending={pending}
          onClose={() => setConfirm(false)}
          onConfirm={() => void run("import")}
        />
      )}
    </div>
  );
}
