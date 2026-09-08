"use client";

import React from "react";
import { useTheme } from "./ThemeProvider";
import { Sun, Moon } from "lucide-react";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      aria-label="Toggle Dark/Light Mode"
      title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
      className="p-2 rounded-md border border-border bg-card text-foreground hover:bg-muted transition-colors flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-primary/40"
    >
      {theme === "light" ? (
        <Moon className="w-4 h-4 text-slate-700" />
      ) : (
        <Sun className="w-4 h-4 text-amber-400" />
      )}
    </button>
  );
}
