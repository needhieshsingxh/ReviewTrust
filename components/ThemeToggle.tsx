"use client";

import React from "react";
import { useTheme } from "./ThemeProvider";
import { Sun, Moon } from "lucide-react";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle Dark/Light Mode"
      title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-foreground transition-ui hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {theme === "light" ? (
        <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      ) : (
        <Sun className="h-4 w-4 text-warning-text" aria-hidden="true" />
      )}
    </button>
  );
}
