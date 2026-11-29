"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useAccount } from "@/context/AccountContext";
import { errorMessage } from "@/lib/api";
import { claimBrowserHistory, legacyToken } from "@/lib/auth";

export default function ProfilePage() {
  const { user, signOut } = useAccount();
  const router = useRouter();
  const [hasLegacy, setHasLegacy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { setHasLegacy(Boolean(legacyToken())); }, []);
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
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-10">
      <header>
        <h1 className="text-2xl font-bold">Your profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">Account details and private analysis history.</p>
      </header>
      <section className="space-y-5 rounded-lg border border-border bg-card p-5 sm:p-6">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-xs text-muted-foreground">Name</dt><dd className="break-words font-medium">{user.name}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="break-words font-medium">{user.email}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Sign-in method</dt><dd>{user.method === "google" ? "Google" : "Email and password"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Member since</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-3">
          <Link href="/history" className="rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">View history</Link>
          <button type="button" onClick={() => void run("logout")} disabled={pending}
            className="rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50">Sign out</button>
        </div>
      </section>
      {hasLegacy && <section className="space-y-2 rounded-lg border border-border bg-card p-5 sm:p-6">
        <h2 className="font-semibold">Import browser history</h2>
        <p className="text-sm text-muted-foreground">Move analyses saved with this browser’s earlier access token to your account.</p>
        <button type="button" disabled={pending} onClick={() => setConfirm(true)} className="text-sm font-semibold text-primary">Import to my account</button>
      </section>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {confirm && <ConfirmDialog title="Import browser history?"
        description="Confirm that the previous analyses on this browser are yours. They will become private to this account."
        action="Import history" pending={pending} onClose={() => setConfirm(false)} onConfirm={() => void run("import")} />}
    </div>
  );
}
