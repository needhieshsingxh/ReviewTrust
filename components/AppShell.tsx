"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Clock,
  FilePlus2,
  GitCompareArrows,
  Home,
  LayoutDashboard,
  Puzzle,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useAccount } from "@/context/AccountContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Footer } from "@/components/Footer";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  section: "workspace" | "platform";
}

const APP_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home, section: "workspace" },
  { href: "/analyze", label: "Analyze", icon: FilePlus2, section: "workspace" },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "workspace" },
  { href: "/compare", label: "Compare", icon: GitCompareArrows, section: "workspace" },
  { href: "/history", label: "History", icon: Clock, section: "workspace" },
  { href: "/extension", label: "Extension", icon: Puzzle, section: "platform" },
  { href: "/evaluation", label: "Model Performance", icon: BarChart3, section: "platform" },
];

const PUBLIC_NAV_ITEMS = [
  { href: "/analyze", label: "Analyze" },
  { href: "/compare", label: "Compare" },
  { href: "/extension", label: "Extension" },
  { href: "/evaluation", label: "Model Performance" },
];

function pageTitle(pathname: string): { section: string; title: string } {
  if (pathname === "/") return { section: "ReviewTrust", title: "Overview" };
  if (pathname === "/analyze") return { section: "Workspace", title: "New analysis" };
  if (pathname === "/processing") return { section: "Workspace", title: "Analysis progress" };
  if (pathname === "/dashboard") return { section: "Workspace", title: "Dashboard" };
  if (pathname === "/compare") return { section: "Workspace", title: "Compare products" };
  if (pathname === "/history") return { section: "Workspace", title: "History" };
  if (pathname === "/extension") return { section: "Platform", title: "Browser extension" };
  if (pathname === "/extension/authorize") return { section: "Account", title: "Extension access" };
  if (pathname === "/evaluation") return { section: "Research", title: "Model Performance" };
  if (pathname === "/profile") return { section: "Account", title: "Profile" };
  if (pathname.startsWith("/review/")) return { section: "Dashboard", title: "Review detail" };
  if (pathname === "/login") return { section: "Account", title: "Sign in" };
  if (pathname === "/register") return { section: "Account", title: "Create account" };
  return { section: "ReviewTrust", title: "Workspace" };
}

function BrandMark() {
  return (
    <Link
      href="/"
      className="inline-flex items-center gap-2.5 rounded-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-white">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="text-sm font-semibold tracking-tight text-foreground" translate="no">
        ReviewTrust
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const { user, loading } = useAccount();

  const isStandaloneLayout =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/extension/authorize";

  const context = pageTitle(pathname);

  if (isStandaloneLayout) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <header className="sticky top-0 z-50 border-b border-border bg-surface/90 backdrop-blur-sm">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
            <BrandMark />
            <nav
              aria-label="Main navigation"
              className="order-last flex w-full items-center gap-1 overflow-x-auto pb-0.5 md:order-none md:w-auto md:pb-0"
            >
              {PUBLIC_NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 items-center rounded-md px-2.5 text-xs font-medium transition-ui sm:px-3 sm:text-sm",
                      active
                        ? "bg-elevated text-foreground"
                        : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="flex items-center gap-2">
              {!loading && (
                <Link
                  href={user ? "/profile" : "/login"}
                  className={buttonStyles({ variant: "secondary", size: "sm" })}
                >
                  <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{user ? "Profile" : "Sign in"}</span>
                </Link>
              )}
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main id="main-content" className="w-full min-w-0 flex-1">
          {children}
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:grid-rows-[3.5rem_minmax(0,1fr)_auto]">
      {/* Single unified contextual header (visible on all screen sizes -> single ThemeToggle in DOM) */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface/90 px-4 backdrop-blur-sm sm:px-6 lg:col-start-2 lg:row-start-1">
        <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
          <BrandMark />
          <span className="text-border" aria-hidden="true">/</span>
          <span className="truncate text-xs font-medium text-muted-foreground">{context.title}</span>
        </div>

        <div className="hidden min-w-0 items-center gap-2 text-xs lg:flex">
          <span className="text-muted-foreground">{context.section}</span>
          <span className="text-border" aria-hidden="true">/</span>
          <span className="truncate font-semibold text-foreground">{context.title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {pathname !== "/analyze" && (
            <Link
              href="/analyze"
              className={buttonStyles({ variant: "primary", size: "sm", className: "hidden sm:inline-flex" })}
            >
              New analysis
            </Link>
          )}
          {!loading && (
            <Link
              href={user ? "/profile" : "/login"}
              aria-current={pathname === "/profile" ? "page" : undefined}
              className={buttonStyles({ variant: "secondary", size: "sm", className: "lg:hidden" })}
            >
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user ? "Profile" : "Sign in"}</span>
            </Link>
          )}
          <ThemeToggle />
        </div>
      </header>

      {/* Left sidebar on desktop; horizontal sub-nav strip below header on tablet/mobile */}
      <aside className="border-b border-border bg-surface lg:sticky lg:top-0 lg:col-start-1 lg:row-start-1 lg:row-span-3 lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r">
        <div className="hidden h-14 items-center border-b border-border px-4 lg:flex">
          <BrandMark />
        </div>

        <nav
          aria-label="Main navigation"
          className="flex flex-1 items-center gap-1 overflow-x-auto px-3 py-1.5 lg:flex-col lg:items-stretch lg:gap-0.5 lg:overflow-y-auto lg:px-3 lg:py-3"
        >
          <p className="hidden px-2.5 pb-1.5 pt-0.5 text-[11px] font-medium text-muted-foreground lg:block">
            Workspace
          </p>
          {APP_NAV_ITEMS.filter((item) => item.section === "workspace").map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href === "/dashboard" && pathname.startsWith("/review/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-ui lg:min-h-9 lg:gap-2.5 lg:text-[13px]",
                  active
                    ? "bg-elevated text-foreground font-semibold"
                    : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground",
                )}
              >
                <Icon
                  className={cn("h-3.5 w-3.5 shrink-0 lg:h-4 lg:w-4", active ? "text-accent" : "text-muted-foreground")}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="my-2 hidden border-t border-border lg:block" role="separator" />
          <p className="hidden px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-muted-foreground lg:block">
            Tools & Research
          </p>
          {APP_NAV_ITEMS.filter((item) => item.section === "platform").map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-ui lg:min-h-9 lg:gap-2.5 lg:text-[13px]",
                  active
                    ? "bg-elevated text-foreground font-semibold"
                    : "text-muted-foreground hover:bg-elevated/60 hover:text-foreground",
                )}
              >
                <Icon
                  className={cn("h-3.5 w-3.5 shrink-0 lg:h-4 lg:w-4", active ? "text-accent" : "text-muted-foreground")}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden border-t border-border p-3 lg:block">
          {!loading && (
            <Link
              href={user ? "/profile" : "/login"}
              aria-current={pathname === "/profile" ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition-ui",
                pathname === "/profile"
                  ? "border-accent/40 bg-elevated text-foreground"
                  : "border-border bg-background/60 text-foreground hover:bg-elevated",
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-elevated text-muted-foreground">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{user ? user.name : "Sign in"}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {user ? "Profile & history" : "Access private reports"}
                </span>
              </span>
            </Link>
          )}
        </div>
      </aside>

      <main id="main-content" className="w-full min-w-0 flex-1 lg:col-start-2 lg:row-start-2">
        {children}
      </main>
      <div className="lg:col-start-2 lg:row-start-3">
        <Footer />
      </div>
    </div>
  );
}
