"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { ShieldCheck, UserRound } from "lucide-react";
import { useAccount } from "@/context/AccountContext";

export function Navbar() {
  const pathname = usePathname();
  const { user, loading } = useAccount();

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/analyze", label: "Analyze" },
    { href: "/dashboard", label: "Dashboard" },
    { href: "/compare", label: "Compare" },
    { href: "/history", label: "History" },
    { href: "/extension", label: "Extension" },
    { href: "/evaluation", label: "Model Performance" },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card/90 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* Brand Logo & Name */}
        <Link href="/" className="flex items-center gap-2.5 font-semibold text-foreground group">
          <div className="w-9 h-9 rounded-md bg-primary flex items-center justify-center text-primary-foreground shadow-sm group-hover:bg-primary-hover transition-colors">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-bold tracking-tight text-foreground">
              ReviewTrust
            </span>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav aria-label="Main navigation" className="order-last md:order-none w-full md:w-auto flex items-center gap-1 overflow-x-auto sm:gap-2">
          {navLinks.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center px-2 sm:px-3.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-muted text-foreground font-semibold border border-border/80"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Action controls */}
        <div className="flex items-center gap-3">
          {!loading && <Link href={user ? "/profile" : "/login"} className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted">
            <UserRound className="h-3.5 w-3.5" aria-hidden="true" /> {user ? "Profile" : "Sign in"}
          </Link>}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
