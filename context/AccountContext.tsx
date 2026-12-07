"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { errorMessage, SESSION_EXPIRED } from "@/lib/api";
import { endSession, getSession, type Account, type Session } from "@/lib/auth";

const SESSION_CHANGED = "reviewtrust.session-changed";
const PRIVATE_ROUTES = new Set([
  "/analyze", "/dashboard", "/compare", "/history", "/processing", "/profile", "/extension/authorize",
]);

interface AccountContextValue {
  user: Account | null;
  googleEnabled: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signedIn: (user: Account) => void;
  signOut: () => Promise<void>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ user: null, googleEnabled: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const checking = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    checking.current?.abort();
    const controller = new AbortController();
    checking.current = controller;
    try {
      const current = await getSession(controller.signal);
      if (!controller.signal.aborted) {
        setSession(current);
        setError(null);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sync = () => void refresh();
    const expired = () => {
      setSession((current) => ({ ...current, user: null }));
      sync();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === SESSION_CHANGED) expired();
    };
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener(SESSION_EXPIRED, expired);
    window.addEventListener("storage", storage);
    return () => {
      checking.current?.abort();
      window.removeEventListener("focus", sync);
      window.removeEventListener(SESSION_EXPIRED, expired);
      window.removeEventListener("storage", storage);
    };
  }, [refresh]);

  const signedIn = useCallback((user: Account | null) => {
    checking.current?.abort();
    setSession((current) => ({ ...current, user }));
    setLoading(false);
    setError(null);
    try {
      window.localStorage.setItem(SESSION_CHANGED, window.crypto.randomUUID());
    } catch {
      // Focus-based session checks still work when local storage is unavailable.
    }
  }, []);

  async function signOut() {
    await endSession();
    signedIn(null);
  }

  return (
    <AccountContext.Provider value={{ ...session, loading, error, refresh, signedIn, signOut }}>
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used within AccountProvider.");
  return context;
}

export function AccountGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, error, refresh } = useAccount();
  if (!PRIVATE_ROUTES.has(pathname) && !pathname.startsWith("/review/")) return children;
  if (loading || !user) {
    const next = loading ? pathname : pathname + window.location.search;
    return (
      <section className="mx-auto my-12 max-w-md space-y-4 rounded-xl border border-border bg-surface p-6 sm:p-8">
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            {loading ? "Checking your session…" : "Sign in to ReviewTrust"}
          </h1>
          {error ? (
            <p role="alert" className="text-sm text-negative-text">{error}</p>
          ) : !loading && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Run analyses and access your private reports and history.
            </p>
          )}
        </div>
        {error ? (
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex min-h-9 items-center rounded-md border border-border bg-elevated px-3.5 py-2 text-sm font-medium text-foreground transition-ui hover:bg-muted"
          >
            Try again
          </button>
        ) : !loading && (
          <Link
            href={{ pathname: "/login", query: { next } }}
            className="inline-flex min-h-9 items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-ui hover:bg-primary-hover"
          >
            Sign in
          </Link>
        )}
      </section>
    );
  }
  return children;
}

export function returnPath(value: string | null) {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020]/u.test(value)) return "/history";
  const target = new URL(value, "https://reviewtrust.invalid");
  if (target.origin !== "https://reviewtrust.invalid" ||
      (!PRIVATE_ROUTES.has(target.pathname) && !target.pathname.startsWith("/review/"))) return "/history";
  return target.pathname + target.search;
}
